"use server"
import * as services from "../admin-service"

import { db } from "@/lib/db"
import { installmentApplications, orders, products, type ContactStatus, type OrderStatus, type ScheduleEntry } from "@/lib/db/schema"
import { createAdminSession, destroyAdminSession, isAdmin, verifyPassword } from "@/lib/admin-auth"
import { updateMessageStatus } from "@/lib/contact/queries"
import { getAllOrders, getOrderById, updateOrderStatus, updateOrderTracking } from "@/lib/orders/queries"
import { runOrderAutomation } from "@/lib/orders/automation"
import { sendPaymentReminderEmail } from "@/lib/email/order-emails"
import { unblockCustomer } from "@/lib/security/blocked-customers"
import { sendInstallmentPaymentStatusEmail } from "@/lib/email/installment-emails"
import { getAdminProductBySlug, type AdminProductDetail } from "@/lib/catalog/queries"

import { getMessagesForConversation, getUnreadConversationCount, listConversationsForAdmin, markReadForAdmin, setConversationMode } from "@/lib/chat/queries"
import type { ChatMode } from "@/lib/db/schema"
import { desc, eq, isNull } from "drizzle-orm"
import { revalidatePath } from "next/cache"

export async function adminLogin(password: string): Promise<{ ok: boolean; error?: string }> {
  if (!verifyPassword(password)) {
    return { ok: false, error: "Incorrect password" }
  }
  await createAdminSession()
  return { ok: true }
}

export async function adminLogout(): Promise<void> {
  await destroyAdminSession()
  revalidatePath("/admin")
}

async function assertAdmin() {
  if (!(await isAdmin())) throw new Error("Unauthorized")
}

/** List applications for the admin table. Excludes the raw ID number for safety in list view. */
export async function listApplications() {
  await assertAdmin()
  return db
    .select({
      id: installmentApplications.id,
      applicationRef: installmentApplications.applicationRef,
      status: installmentApplications.status,
      firstName: installmentApplications.firstName,
      lastName: installmentApplications.lastName,
      email: installmentApplications.email,
      country: installmentApplications.country,
      totalAmountCents: installmentApplications.totalAmountCents,
      downPaymentCents: installmentApplications.downPaymentCents,
      currency: installmentApplications.currency,
      createdAt: installmentApplications.createdAt,
    })
    .from(installmentApplications)
    .where(isNull(installmentApplications.archivedAt))
    .orderBy(desc(installmentApplications.createdAt))
}

export async function getApplicationDetail(id: number) {
  await assertAdmin()
  const rows = await db.select().from(installmentApplications).where(eq(installmentApplications.id, id)).limit(1)
  const app = rows[0]
  if (!app) return null
  const order = app.orderId ? await getOrderById(app.orderId) : null
  return { ...app, order }
}

export async function decideApplication(
  id: number,
  decision: "approved" | "rejected",
  notes?: string,
): Promise<{ ok: boolean; error?: string }> {
  await assertAdmin()
  return services.decideApplication(id, decision, notes)
}

/**
 * Admin confirms a specific schedule entry (down payment or installment) was
 * actually received. Recomputes the linked order's status from the updated
 * schedule: "partially_paid" once the down payment is in, "paid" once every
 * entry is settled.
 */
export async function confirmInstallmentPayment(
  id: number,
  scheduleIndex: number,
): Promise<{ ok: boolean; error?: string }> {
  await assertAdmin()
  const rows = await db.select().from(installmentApplications).where(eq(installmentApplications.id, id)).limit(1)
  const app = rows[0]
  if (!app) return { ok: false, error: "not_found" }

  const schedule = [...app.schedule] as ScheduleEntry[]
  const entry = schedule[scheduleIndex]
  if (!entry) return { ok: false, error: "invalid_entry" }

  if (entry.status !== "paid") {
    schedule[scheduleIndex] = { ...entry, status: "paid", paid: true }
    await db
      .update(installmentApplications)
      .set({ schedule, updatedAt: new Date() })
      .where(eq(installmentApplications.id, id))
  }

  const allPaid = schedule.every((s) => s.status === "paid")
  const downPaid = schedule[0]?.status === "paid"
  const nextStatus: OrderStatus = allPaid ? "paid" : downPaid ? "partially_paid" : "awaiting_payment"

  if (app.orderId) {
    await updateOrderStatus(app.orderId, nextStatus)
    revalidatePath("/admin/orders")
  }

  try {
    const result = await sendInstallmentPaymentStatusEmail({ ...app, schedule }, scheduleIndex, nextStatus)
    if (!result.sent) {
      console.error("[v0] Installment payment status email was not sent:", result.error ?? "email delivery skipped")
    }
  } catch (error) {
    console.error("[v0] Installment payment status email failed:", error)
  }

  revalidatePath("/admin/applications")
  revalidatePath(`/admin/applications/${id}`)
  return { ok: true }
}

/* ------------------------------- catalog ------------------------------- */

export type ProductInput = {
  priceCents: number
  compareAtCents?: number | null
  stock: number
  featured: boolean
}

/** Admin: update the price / stock / flags of a product. */
export async function updateProduct(
  slug: string,
  input: ProductInput,
): Promise<{ ok: boolean; error?: string }> {
  await assertAdmin()

  if (!Number.isInteger(input.priceCents) || input.priceCents < 0) {
    return { ok: false, error: "Invalid price" }
  }
  if (!Number.isInteger(input.stock) || input.stock < 0) {
    return { ok: false, error: "Invalid stock" }
  }

  await db
    .update(products)
    .set({
      priceCents: input.priceCents,
      compareAtCents: input.compareAtCents && input.compareAtCents > 0 ? input.compareAtCents : null,
      stock: input.stock,
      featured: input.featured,
      updatedAt: new Date(),
    })
    .where(eq(products.slug, slug))

  revalidatePath("/admin/catalog")
  revalidatePath(`/admin/catalog/${slug}`)
  return { ok: true }
}

/* ---- full product create / edit / archive ---- */

export type { ProductDetailsInput } from "../admin-service"
import { type ProductDetailsInput, validateProduct, toProductValues } from "../admin-service"
export async function createProduct(
  input: ProductDetailsInput,
): Promise<{ ok: boolean; error?: string; slug?: string }> {
  await assertAdmin()
  return services.createProduct(input)
}

export async function updateProductDetails(
  slug: string,
  input: ProductDetailsInput,
): Promise<{ ok: boolean; error?: string }> {
  await assertAdmin()
  const err = validateProduct(input)
  if (err) return { ok: false, error: err }
  await db.update(products).set(toProductValues(input)).where(eq(products.slug, slug))
  revalidatePath("/admin/catalog")
  revalidatePath(`/admin/catalog/${slug}`)
  revalidatePath("/", "layout")
  return { ok: true }
}

export async function setProductArchived(slug: string, archived: boolean): Promise<{ ok: boolean }> {
  await assertAdmin()
  await db.update(products).set({ archived, updatedAt: new Date() }).where(eq(products.slug, slug))
  revalidatePath("/admin/catalog")
  revalidatePath("/", "layout")
  return { ok: true }
}

export async function getProductForEdit(slug: string): Promise<AdminProductDetail | null> {
  await assertAdmin()
  return getAdminProductBySlug(slug)
}

/* -------------------------------- orders ------------------------------- */

export async function setOrderStatus(orderId: string, status: OrderStatus): Promise<{ ok: boolean }> {
  await assertAdmin()
  await updateOrderStatus(orderId, status)
  revalidatePath("/admin/orders")
  revalidatePath(`/admin/orders/${orderId}`)
  return { ok: true }
}

/**
 * Manually runs the same paid→processing→shipped automation the hourly cron
 * job runs, for testing or to catch up immediately instead of waiting for
 * the next scheduled run.
 */
export async function runOrderAutomationNow(): Promise<{
  ok: boolean
  movedToProcessing: number
  movedToShipped: number
}> {
  await assertAdmin()
  const result = await runOrderAutomation()
  revalidatePath("/admin/orders")
  revalidatePath("/admin/shipments")
  return {
    ok: true,
    movedToProcessing: result.movedToProcessing.length,
    movedToShipped: result.movedToShipped.length,
  }
}

/**
 * Cancels a suspicious order and blocks the buyer's email from placing any
 * further orders. Checkout (placeOrder) rejects new orders from a blocked
 * email with "account_blocked" until an admin unblocks them.
 */
export async function blockCustomerForOrder(orderId: string, reason: string): Promise<{ ok: boolean }> {
  await assertAdmin()
  return services.blockCustomerForOrder(orderId, reason)
}

export async function unblockCustomerEmail(email: string): Promise<{ ok: boolean }> {
  await assertAdmin()
  await unblockCustomer(email)
  revalidatePath("/admin/orders")
  return { ok: true }
}

const UNPAID_STATUSES: OrderStatus[] = ["pending", "awaiting_payment", "reviewing_payment"]

/**
 * Sends the "have you completed payment?" check-in email to one order,
 * regardless of its current status — used for a specific order the admin
 * wants to follow up on even if it isn't in an unpaid state.
 */
export async function sendPaymentReminderToOrder(orderId: string): Promise<{ ok: boolean; skipped: boolean }> {
  await assertAdmin()
  const order = await getOrderById(orderId)
  if (!order) throw new Error("Order not found")
  const result = await sendPaymentReminderEmail(order)
  return { ok: result.sent, skipped: Boolean(result.skipped) }
}

/**
 * Sends the payment check-in email to every order still unpaid
 * (pending / awaiting_payment / reviewing_payment), across all payment
 * methods. Returns per-order results so the admin can see who was emailed.
 */
export async function sendPaymentRemindersToUnpaidOrders(): Promise<{
  sent: { orderNumber: string; email: string }[]
  skipped: { orderNumber: string; email: string }[]
}> {
  await assertAdmin()
  const allOrders = await getAllOrders()
  const unpaid = allOrders.filter((o) => UNPAID_STATUSES.includes(o.status) && !o.archivedAt)

  const sent: { orderNumber: string; email: string }[] = []
  const skipped: { orderNumber: string; email: string }[] = []

  for (const order of unpaid) {
    const result = await sendPaymentReminderEmail(order)
    if (result.sent) {
      sent.push({ orderNumber: order.orderNumber, email: order.email })
    } else {
      skipped.push({ orderNumber: order.orderNumber, email: order.email })
    }
  }

  return { sent, skipped }
}

export async function setOrderTracking(
  orderId: string,
  input: { trackingNumber: string; trackingUrl?: string; carrier?: string },
): Promise<{ ok: boolean; error?: string }> {
  await assertAdmin()

  const trackingNumber = input.trackingNumber.trim()
  if (!trackingNumber) {
    return { ok: false, error: "Tracking number is required" }
  }
  const trackingUrl = input.trackingUrl?.trim() || undefined
  if (trackingUrl && !/^https?:\/\//i.test(trackingUrl)) {
    return { ok: false, error: "Tracking link must start with http:// or https://" }
  }

  const order = await updateOrderTracking(orderId, {
    trackingNumber,
    trackingUrl,
    carrier: input.carrier?.trim() || undefined,
  })

  revalidatePath("/admin/orders")
  revalidatePath(`/admin/orders/${orderId}`)
  return { ok: true }
}

/* ------------------------------- messages ------------------------------ */

export async function setMessageStatus(id: string, status: ContactStatus): Promise<{ ok: boolean }> {
  await assertAdmin()
  await updateMessageStatus(id, status)
  revalidatePath("/admin/messages")
  return { ok: true }
}

/* ------------------------------- live chat ------------------------------ */

export async function listChatConversations() {
  await assertAdmin()
  return listConversationsForAdmin()
}

export async function getUnreadChatCount(): Promise<number> {
  await assertAdmin()
  return getUnreadConversationCount()
}

export async function getChatThread(conversationId: string) {
  await assertAdmin()
  const messages = await getMessagesForConversation(conversationId)
  await markReadForAdmin(conversationId)
  return messages
}

export async function sendAdminReply(conversationId: string, text: string): Promise<{ ok: boolean; error?: string }> {
  await assertAdmin()
  return services.sendAdminReply(conversationId, text)
}

export async function setChatMode(conversationId: string, mode: ChatMode): Promise<{ ok: boolean }> {
  await assertAdmin()
  await setConversationMode(conversationId, mode)
  revalidatePath("/admin/chat")
  return { ok: true }
}
