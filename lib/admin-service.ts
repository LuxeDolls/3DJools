import "server-only"
import { db } from "@/lib/db"
import { installmentApplications, orders, products } from "@/lib/db/schema"
import { getOrderById, mergeOrderNotes, updateOrderStatus } from "@/lib/orders/queries"
import { blockCharacteristic, blockCustomer, blockIpAddress } from "@/lib/security/blocked-customers"
import { parseOrderNotes } from "@/lib/orders/notes"
import {
  sendInstallmentApplicationApprovedEmail,
  sendInstallmentApplicationRejectedEmail,
} from "@/lib/email/installment-emails"
import type { Availability, CategorySlug, ProductSpec, Technology, UseCase } from "@/lib/catalog/types"
import { insertMessage, setConversationMode, touchConversation } from "@/lib/chat/queries"
import { and, eq, isNull } from "drizzle-orm"
import { revalidatePath } from "next/cache"

export type ProductDetailsInput = {
  name: string
  brandSlug: string
  category: CategorySlug
  technology: Technology | null
  useCases: UseCase[]
  priceCents: number
  compareAtCents: number | null
  availability: Availability
  stock: number
  gtin: string | null
  ean: string | null
  mpn: string
  shortDescription: string
  description: string
  highlights: string[]
  specs: ProductSpec[]
  images: string[]
  featured: boolean
  bestseller: boolean
  weightKg: number
  buildVolumeMm: { x: number; y: number; z: number } | null
}

const CATEGORY_SLUGS: CategorySlug[] = [
  "printers",
  "filaments",
  "resins",
  "spare-parts",
  "accessories",
  "scanners",
  "laser-engravers",
]
const TECHNOLOGIES: Technology[] = ["fdm", "resin", "laser"]
const AVAILABILITIES: Availability[] = ["in_stock", "out_of_stock", "preorder"]
const USE_CASES: UseCase[] = ["home", "makers", "business", "engineering"]

function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
}

export function validateProduct(input: ProductDetailsInput): string | null {
  if (!input.name?.trim()) return "Name is required"
  if (!input.brandSlug?.trim()) return "Brand is required"
  if (!CATEGORY_SLUGS.includes(input.category)) return "Invalid category"
  if (!Number.isInteger(input.priceCents) || input.priceCents <= 0) return "Invalid price"
  if (input.compareAtCents != null && (!Number.isInteger(input.compareAtCents) || input.compareAtCents < 0))
    return "Invalid compare-at price"
  if (!Number.isInteger(input.stock) || input.stock < 0) return "Invalid stock"
  if (input.technology != null && !TECHNOLOGIES.includes(input.technology)) return "Invalid technology"
  if (!AVAILABILITIES.includes(input.availability)) return "Invalid availability"
  return null
}

export function toProductValues(input: ProductDetailsInput) {
  const bv = input.buildVolumeMm
  const validBv = bv && [bv.x, bv.y, bv.z].every((n) => Number.isFinite(n) && n > 0) ? bv : null
  return {
    name: input.name.trim(),
    brandSlug: input.brandSlug,
    category: input.category,
    technology: input.technology ?? null,
    useCases: (input.useCases ?? []).filter((u) => USE_CASES.includes(u)),
    priceCents: input.priceCents,
    compareAtCents: input.compareAtCents && input.compareAtCents > 0 ? input.compareAtCents : null,
    availability: input.availability,
    stock: input.stock,
    gtin: input.gtin?.trim() || null,
    ean: input.ean?.trim() || null,
    mpn: input.mpn?.trim() || "",
    shortDescription: input.shortDescription?.trim() || "",
    description: input.description?.trim() || "",
    highlights: (input.highlights ?? []).map((h) => h.trim()).filter(Boolean),
    specs: (input.specs ?? [])
      .filter((s) => s.label?.trim() && s.value?.trim())
      .map((s) => ({ key: s.key?.trim() || slugify(s.label), label: s.label.trim(), value: s.value.trim() })),
    images: (input.images ?? []).map((i) => i.trim()).filter(Boolean),
    featured: !!input.featured,
    bestseller: !!input.bestseller,
    weightKg: Number.isFinite(input.weightKg) && input.weightKg > 0 ? input.weightKg : 0,
    buildVolumeMm: validBv,
    updatedAt: new Date(),
  }
}

async function uniqueSlug(base: string): Promise<string> {
  const root = slugify(base) || "product"
  const existing = await db.select({ slug: products.slug }).from(products)
  const taken = new Set(existing.map((r) => r.slug))
  if (!taken.has(root)) return root
  let n = 2
  while (taken.has(`${root}-${n}`)) n++
  return `${root}-${n}`
}

async function nextNumericProductId(): Promise<string> {
  const existing = await db.select({ productId: products.productId }).from(products)
  let maxId = 100000
  for (const row of existing) {
    const n = Number.parseInt(row.productId, 10)
    if (Number.isFinite(n) && n > maxId) maxId = n
  }
  return String(maxId + 1)
}

export async function decideApplication(
  id: number,
  decision: "approved" | "rejected",
  notes?: string,
  pendingOnly = false,
): Promise<{ ok: boolean; error?: string }> {
  const rows = await db.select().from(installmentApplications).where(eq(installmentApplications.id, id)).limit(1)
  const app = rows[0]
  if (!app) return { ok: false, error: "not_found" }

  const linked = pendingOnly && app.orderId ? await getOrderById(app.orderId) : null
  if (
    pendingOnly &&
    app.orderId &&
    (!linked || linked.archivedAt || !["pending", "awaiting_payment"].includes(linked.status))
  )
    return { ok: false }
  const changed = await db
    .update(installmentApplications)
    .set({
      status: decision,
      adminNotes: notes?.trim() || null,
      reviewedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(installmentApplications.id, id),
        pendingOnly ? eq(installmentApplications.status, "pending") : undefined,
        pendingOnly ? isNull(installmentApplications.archivedAt) : undefined,
      ),
    )
  if (!changed.rowCount) return { ok: false }

  // Approving moves the linked order into "awaiting_payment" so the down
  // payment becomes due; rejecting cancels the order outright.
  if (app.orderId) {
    await updateOrderStatus(
      app.orderId,
      decision === "approved" ? "awaiting_payment" : "cancelled",
      linked?.status,
    )
    revalidatePath("/admin/orders")
  }

  try {
    const result =
      decision === "approved"
        ? await sendInstallmentApplicationApprovedEmail(app)
        : await sendInstallmentApplicationRejectedEmail(app)
    if (!result.sent) {
      console.error("[v0] Installment decision email was not sent:", result.error ?? "email delivery skipped")
    }
  } catch (err) {
    console.error("[v0] Installment decision email failed:", err)
  }

  revalidatePath("/admin/applications")
  revalidatePath(`/admin/applications/${id}`)
  return { ok: true }
}

export async function createProduct(
  input: ProductDetailsInput,
): Promise<{ ok: boolean; error?: string; slug?: string }> {
  const err = validateProduct(input)
  if (err) return { ok: false, error: err }
  const [slug, productId] = await Promise.all([uniqueSlug(input.name), nextNumericProductId()])
  await db.insert(products).values({
    id: productId,
    productId,
    slug,
    ...toProductValues(input),
    archived: false,
    createdAt: new Date(),
  })
  revalidatePath("/admin/catalog")
  revalidatePath("/", "layout")
  return { ok: true, slug }
}

export async function blockCustomerForOrder(orderId: string, reason: string): Promise<{ ok: boolean }> {
  const order = await getOrderById(orderId)
  if (!order) throw new Error("Order not found")

  const blockReason = reason.trim() || "Blocked by admin"
  const notes = parseOrderNotes(order.notes)
  await blockCustomer(order.email, { reason: blockReason, orderNumber: order.orderNumber })
  if (notes.client_ip) {
    await blockIpAddress(notes.client_ip, {
      reason: blockReason,
      orderNumber: order.orderNumber,
      email: order.email,
    })
  }
  if (order.shippingName) {
    await blockCharacteristic("name", order.shippingName, {
      reason: blockReason,
      orderNumber: order.orderNumber,
    })
  }
  if (order.shippingAddress1) {
    await blockCharacteristic("address", order.shippingAddress1, {
      reason: blockReason,
      orderNumber: order.orderNumber,
    })
  }
  if (order.shippingPostalCode) {
    await blockCharacteristic("postal_code", order.shippingPostalCode, {
      reason: blockReason,
      orderNumber: order.orderNumber,
    })
  }
  await updateOrderStatus(orderId, "cancelled")
  await mergeOrderNotes(orderId, { blocked_reason: blockReason })

  revalidatePath("/admin/orders")
  revalidatePath(`/admin/orders/${orderId}`)
  return { ok: true }
}

export async function sendAdminReply(
  conversationId: string,
  text: string,
): Promise<{ ok: boolean; error?: string }> {
  const content = text.trim().slice(0, 4000)
  if (!content) return { ok: false, error: "Message is empty" }

  await insertMessage(conversationId, "admin", content)
  await setConversationMode(conversationId, "human")
  await touchConversation(conversationId, { unreadForAdmin: false })
  revalidatePath("/admin/chat")
  return { ok: true }
}
