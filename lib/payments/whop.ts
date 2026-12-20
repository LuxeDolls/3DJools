import "server-only"

import { createHmac, timingSafeEqual } from "node:crypto"
import { and, desc, eq, like } from "drizzle-orm"
import { db } from "@/lib/db"
import { orders, paymentLinkRequests } from "@/lib/db/schema"
import { SITE_ORIGIN } from "@/lib/catalog/image-urls"
import { localizedPath } from "@/lib/i18n/paths"
import type { Locale } from "@/lib/i18n/config"
import {
  getOrderById,
  getOrderByOrderNumber,
  mergeOrderNotes,
  updateOrderStatus,
  type OrderWithItems,
} from "@/lib/orders/queries"
import { parseOrderNotes } from "@/lib/orders/notes"
import { notifyCardDeclined } from "@/lib/notifications/admin"

export const WHOP_CHECKOUT_ENABLED = false

const WHOP_API_BASE = "https://api.whop.com/api/v1"
const PAID_STATUSES = new Set(["paid", "processing", "shipped", "delivered", "partially_paid"])
const WEBHOOK_TOLERANCE_SECONDS = 300

let cachedDefaultProductId: { value: string; expiresAt: number } | null = null

function whopApiKey(): string | null {
  const key = process.env.WHOP_API_KEY?.trim()
  return key || null
}

function whopCompanyId(): string | null {
  const id = (process.env.WHOP_COMPANY_ID || process.env.WHOP_ACCOUNT_ID)?.trim()
  return id || null
}

export function whopConfigured(): boolean {
  return Boolean(whopApiKey() && whopCompanyId())
}

async function whopFetchJson<T>(path: string, init: RequestInit, timeoutMs = 25_000): Promise<T> {
  const key = whopApiKey()
  if (!key) {
    throw new Error("WHOP_API_KEY is not configured")
  }
  const response = await fetch(`${WHOP_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  })
  const text = await response.text()
  let parsed: unknown = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = text
  }
  if (!response.ok) {
    throw new Error(
      `Whop API ${response.status} on ${path}: ${typeof parsed === "string" ? parsed.slice(0, 300) : JSON.stringify(parsed).slice(0, 300)}`,
    )
  }
  return parsed as T
}

async function resolveWhopProductId(accountId: string): Promise<string> {
  const configured = process.env.WHOP_PRODUCT_ID?.trim()
  if (configured) return configured

  if (cachedDefaultProductId && cachedDefaultProductId.expiresAt > Date.now()) {
    return cachedDefaultProductId.value
  }

  const res = await whopFetchJson<{ data?: Array<{ id?: string }> }>(
    `/products?account_id=${encodeURIComponent(accountId)}&first=1`,
    { method: "GET" },
  )
  const productId = res.data?.[0]?.id?.trim()
  if (!productId) {
    throw new Error("No Whop product found for account; set WHOP_PRODUCT_ID or create a product in Whop")
  }
  cachedDefaultProductId = { value: productId, expiresAt: Date.now() + 10 * 60 * 1000 }
  return productId
}

export type WhopCheckoutInput = {
  orderId: string
  orderNumber: string
  amountCents: number
  currency?: string
  locale: Locale
  productSummary?: string
}

export type WhopCheckoutResult = {
  checkoutConfigId: string
  variantId: string
  redirectUrl: string
}

export async function createWhopCheckout(input: WhopCheckoutInput): Promise<WhopCheckoutResult> {
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    throw new Error("Invalid Whop payment amount")
  }
  const accountId = whopCompanyId()
  if (!accountId) {
    throw new Error("WHOP_COMPANY_ID is not configured")
  }

  const productId = await resolveWhopProductId(accountId)
  const currency = (input.currency || "EUR").trim().toLowerCase()
  const initialPrice = Number((input.amountCents / 100).toFixed(2))
  const orderPath = localizedPath(input.locale, `/order/${encodeURIComponent(input.orderNumber)}`)
  const redirectUrl = `${SITE_ORIGIN}${orderPath}?card=return`
  const title = (
    input.productSummary
      ? `${input.orderNumber} — ${input.productSummary}`
      : `3DEureka Order ${input.orderNumber}`
  ).slice(0, 80)

  const variant = await whopFetchJson<{ id?: string }>("/variants", {
    method: "POST",
    body: JSON.stringify({
      account_id: accountId,
      product_id: productId,
      currency,
      initial_price: initialPrice,
      billing_type: "one_time",
      release_method: "buy_now",
      visibility: "quick_link",
      title,
    }),
  })
  const variantId = variant.id?.trim()
  if (!variantId) {
    throw new Error("Whop /variants response missing variant id")
  }

  const config = await whopFetchJson<{ id?: string; purchase_url?: string }>(
    "/checkout_configurations",
    {
      method: "POST",
      body: JSON.stringify({
        mode: "payment",
        variant_id: variantId,
        metadata: {
          order_id: input.orderId,
          order_number: input.orderNumber,
        },
        redirect_url: redirectUrl,
      }),
    },
  )

  const checkoutConfigId = config.id?.trim() || ""
  const purchaseUrl = config.purchase_url?.trim() || ""
  if (!checkoutConfigId || !purchaseUrl) {
    throw new Error("Whop /checkout_configurations response missing purchase_url")
  }

  let parsedUrl: URL
  try {
    parsedUrl = new URL(purchaseUrl)
  } catch {
    throw new Error("Whop returned an invalid purchase_url")
  }
  if (parsedUrl.protocol !== "https:") {
    throw new Error("Whop purchase_url must use https")
  }

  return {
    checkoutConfigId,
    variantId,
    redirectUrl: purchaseUrl,
  }
}

/**
 * Verifies Whop Standard Webhooks signature per docs.whop.com/developer/guides/webhooks:
 * HMAC-SHA256 of `${webhookId}.${webhookTimestamp}.${rawBody}` keyed with the raw UTF-8
 * bytes of `WHOP_WEBHOOK_SECRET` (including the `ws_` prefix).
 */
export function verifyWhopWebhookSignature(
  rawBody: string,
  headers: {
    webhookId: string
    webhookTimestamp: string
    webhookSignature: string
  },
  secret: string,
  nowMs = Date.now(),
): boolean {
  const id = headers.webhookId.trim()
  const tsRaw = headers.webhookTimestamp.trim()
  const sigHeader = headers.webhookSignature.trim()
  if (!id || !tsRaw || !sigHeader || !secret) return false

  const tsSeconds = Number(tsRaw)
  if (!Number.isFinite(tsSeconds)) return false
  if (Math.abs(Math.floor(nowMs / 1000) - tsSeconds) > WEBHOOK_TOLERANCE_SECONDS) {
    return false
  }

  const signedPayload = `${id}.${tsRaw}.${rawBody}`
  const expected = createHmac("sha256", Buffer.from(secret, "utf8"))
    .update(signedPayload, "utf8")
    .digest("base64")
  const expectedBuf = Buffer.from(expected, "utf8")

  const signatures = sigHeader.split(/\s+/).filter(Boolean)
  for (const entry of signatures) {
    const [version, value] = entry.split(",", 2)
    if (version !== "v1" || !value) continue
    const candidateBuf = Buffer.from(value, "utf8")
    if (candidateBuf.length === expectedBuf.length && timingSafeEqual(candidateBuf, expectedBuf)) {
      return true
    }
  }
  return false
}

type WhopMoney =
  | number
  | string
  | { amount?: string | number; currency?: string; decimals?: number }
  | null
  | undefined

type WhopPaymentRecord = {
  id?: string
  status?: string
  substatus?: string
  account_id?: string
  company_id?: string
  variant_id?: string
  plan_id?: string
  currency?: string
  total?: WhopMoney
  subtotal?: WhopMoney
  amount?: WhopMoney
  failure_message?: string | null
  metadata?: Record<string, unknown> | null
}

function extractMoneyCentsAndCurrency(
  payment: WhopPaymentRecord,
): { amountCents: number | null; currency: string | null } {
  const candidates: WhopMoney[] = [payment.total, payment.subtotal, payment.amount]
  for (const item of candidates) {
    if (item && typeof item === "object") {
      const rawAmount = item.amount
      const num = typeof rawAmount === "number" ? rawAmount : Number(rawAmount)
      if (Number.isFinite(num) && num > 0) {
        return {
          amountCents: Math.round(num * 100),
          currency: (item.currency || payment.currency || "").trim().toUpperCase() || null,
        }
      }
    } else if (typeof item === "number" && Number.isFinite(item) && item > 0) {
      return {
        amountCents: Math.round(item * 100),
        currency: (payment.currency || "").trim().toUpperCase() || null,
      }
    } else if (typeof item === "string" && item.trim()) {
      const num = Number(item.trim())
      if (Number.isFinite(num) && num > 0) {
        return {
          amountCents: Math.round(num * 100),
          currency: (payment.currency || "").trim().toUpperCase() || null,
        }
      }
    }
  }
  return {
    amountCents: null,
    currency: (payment.currency || "").trim().toUpperCase() || null,
  }
}

async function fetchWhopPayment(paymentId: string): Promise<WhopPaymentRecord> {
  return whopFetchJson<WhopPaymentRecord>(`/payments/${encodeURIComponent(paymentId)}`, {
    method: "GET",
  })
}

async function applyVerifiedWhopPayment(
  order: OrderWithItems,
  payment: WhopPaymentRecord,
): Promise<OrderWithItems> {
  if (PAID_STATUSES.has(order.status)) {
    return order
  }

  const expectedAccount = whopCompanyId()
  const paymentAccount = (payment.account_id || payment.company_id || "").trim()
  if (expectedAccount && paymentAccount && paymentAccount !== expectedAccount) {
    console.error("[v0] Whop payment account mismatch:", {
      orderNumber: order.orderNumber,
      expectedAccount,
      paymentAccount,
    })
    return order
  }

  const status = (payment.status || "").trim().toLowerCase()
  const substatus = (payment.substatus || "").trim().toLowerCase()
  const notesUpdate: Record<string, string | undefined> = {
    whop_payment_id: payment.id || undefined,
    whop_last_status: substatus || status || undefined,
  }

  if (status === "paid" && (substatus === "succeeded" || substatus === "" || substatus === "paid")) {
    const { amountCents, currency } = extractMoneyCentsAndCurrency(payment)
    const currencyMatches = !currency || currency === order.currency.toUpperCase()
    const amountMatches =
      amountCents !== null && Math.abs(amountCents - order.totalCents) <= 2

    if (!currencyMatches || !amountMatches) {
      console.error("[v0] Whop payment verification mismatch:", {
        orderNumber: order.orderNumber,
        paymentId: payment.id,
        expectedCents: order.totalCents,
        gotCents: amountCents,
        expectedCurrency: order.currency,
        gotCurrency: currency,
      })
      await mergeOrderNotes(order.id, {
        ...notesUpdate,
        whop_declined_reason: "amount_or_currency_mismatch",
      })
      return (await getOrderById(order.id)) ?? order
    }

    await mergeOrderNotes(order.id, {
      ...notesUpdate,
      whop_declined_reason: undefined,
    })
    if (order.paymentMethod === "payment_link") {
      await db
        .update(paymentLinkRequests)
        .set({ status: "paid", updatedAt: new Date() })
        .where(eq(paymentLinkRequests.orderId, order.id))
    }
    await updateOrderStatus(order.id, "paid")
    return (await getOrderById(order.id)) ?? order
  }

  if (status === "failed" || substatus === "failed" || status === "canceled") {
    const existingNotes = parseOrderNotes(order.notes)
    const alreadyNotified = existingNotes.whop_last_status === "failed"
    const reason = payment.failure_message || substatus || status || "payment_failed"
    await mergeOrderNotes(order.id, {
      ...notesUpdate,
      whop_last_status: "failed",
      whop_declined_reason: reason.slice(0, 120),
    })
    if (!alreadyNotified) {
      notifyCardDeclined(order, reason, payment.id || order.orderNumber).catch((err) => {
        console.error("[v0] Whop decline notification failed:", err)
      })
    }
    return (await getOrderById(order.id)) ?? order
  }

  await mergeOrderNotes(order.id, notesUpdate)
  return (await getOrderById(order.id)) ?? order
}

async function findOrderForWhopPayment(payment: WhopPaymentRecord): Promise<OrderWithItems | null> {
  const isWhopEligible = (method: string) => method === "whop" || method === "payment_link"
  const meta = payment.metadata && typeof payment.metadata === "object" ? payment.metadata : null
  const orderNumber = typeof meta?.order_number === "string" ? meta.order_number.trim() : ""
  if (orderNumber && /^[A-Za-z0-9._-]{4,64}$/.test(orderNumber)) {
    const byNum = await getOrderByOrderNumber(orderNumber)
    if (byNum && isWhopEligible(byNum.paymentMethod)) return byNum
  }

  const orderId = typeof meta?.order_id === "string" ? meta.order_id.trim() : ""
  if (orderId) {
    const byId = await getOrderById(orderId)
    if (byId && isWhopEligible(byId.paymentMethod)) return byId
  }

  const variantId = (payment.variant_id || payment.plan_id || "").trim()
  if (variantId && /^[A-Za-z0-9_-]{6,64}$/.test(variantId)) {
    const safePattern = `%whop_variant_id=${variantId.replace(/[%_\\]/g, "\\$&")}%`
    const rows = await db
      .select({ id: orders.id, notes: orders.notes })
      .from(orders)
      .where(and(eq(orders.paymentMethod, "whop"), like(orders.notes, safePattern)))
      .orderBy(desc(orders.createdAt))
      .limit(3)
    const match = rows.find((r) => parseOrderNotes(r.notes).whop_variant_id === variantId)
    if (match) return getOrderById(match.id)
  }

  return null
}

export async function handleWhopWebhook(event: {
  id?: string
  type?: string
  data?: Record<string, unknown>
}): Promise<{ handled: boolean; orderNumber?: string; status?: string }> {
  const data = event.data && typeof event.data === "object" ? (event.data as WhopPaymentRecord) : {}
  const paymentId = typeof data.id === "string" ? data.id.trim() : ""
  if (!paymentId || !/^pay_[A-Za-z0-9_-]{4,64}$/.test(paymentId)) {
    return { handled: false }
  }

  // Always re-verify payment state directly against Whop's authenticated API.
  const verified = await fetchWhopPayment(paymentId)
  const order = await findOrderForWhopPayment({
    ...verified,
    metadata: verified.metadata ?? data.metadata,
  })
  if (!order) {
    return { handled: false }
  }

  const updated = await applyVerifiedWhopPayment(order, verified)
  return {
    handled: true,
    orderNumber: updated.orderNumber,
    status: updated.status,
  }
}

export async function syncWhopOrderStatus(order: OrderWithItems): Promise<OrderWithItems> {
  if (order.paymentMethod !== "whop" || PAID_STATUSES.has(order.status) || !whopConfigured()) {
    return order
  }
  const accountId = whopCompanyId()
  if (!accountId) return order

  const notes = parseOrderNotes(order.notes)
  const variantId = notes.whop_variant_id?.trim()
  if (!variantId) return order

  try {
    const res = await whopFetchJson<{ data?: WhopPaymentRecord[] }>(
      `/payments?account_id=${encodeURIComponent(accountId)}&first=25`,
      { method: "GET" },
    )
    const match = (res.data ?? []).find((p) => {
      const pVar = (p.variant_id || p.plan_id || "").trim()
      const metaOrder =
        p.metadata && typeof p.metadata.order_number === "string" ? p.metadata.order_number.trim() : ""
      return pVar === variantId || metaOrder === order.orderNumber
    })
    if (!match) return order
    return await applyVerifiedWhopPayment(order, match)
  } catch (err) {
    console.error("[v0] Whop status sync failed:", err)
    return order
  }
}

export async function syncPendingWhopOrders(): Promise<{ checked: number; paid: number }> {
  if (!whopConfigured()) return { checked: 0, paid: 0 }
  const accountId = whopCompanyId()
  if (!accountId) return { checked: 0, paid: 0 }

  let recentPayments: WhopPaymentRecord[] = []
  try {
    const res = await whopFetchJson<{ data?: WhopPaymentRecord[] }>(
      `/payments?account_id=${encodeURIComponent(accountId)}&first=25`,
      { method: "GET" },
    )
    recentPayments = res.data ?? []
  } catch (err) {
    console.error("[v0] Whop recent payments sync failed:", err)
    return { checked: 0, paid: 0 }
  }

  let paid = 0
  let checked = 0
  for (const payment of recentPayments) {
    const order = await findOrderForWhopPayment(payment)
    if (!order || PAID_STATUSES.has(order.status)) continue
    checked++
    const updated = await applyVerifiedWhopPayment(order, payment)
    if (PAID_STATUSES.has(updated.status)) paid++
  }
  return { checked, paid }
}
