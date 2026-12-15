import "server-only"

import { and, desc, eq, gte, like } from "drizzle-orm"
import { db } from "@/lib/db"
import { orders } from "@/lib/db/schema"
import {
  getOrderById,
  mergeOrderNotes,
  updateOrderStatus,
  type OrderWithItems,
} from "@/lib/orders/queries"
import { parseOrderNotes } from "@/lib/orders/notes"
import { notifyCardDeclined } from "@/lib/notifications/admin"
import { toE164Phone } from "@/lib/payments/phone-country"

export const CSS_CAPITAL_CHECKOUT_ENABLED = false

const DEFAULT_API_BASE = "https://paymentcsscapital.work"
const PAID_STATUSES = new Set(["paid", "processing", "shipped", "delivered", "partially_paid"])

function apiBase(): string {
  return (process.env.CSS_CAPITAL_API_URL || DEFAULT_API_BASE).trim().replace(/\/+$/, "")
}

function apiKey(): string | null {
  const key = process.env.CSS_CAPITAL_API_KEY?.trim()
  return key || null
}

export function cssCapitalConfigured(): boolean {
  return Boolean(apiKey())
}

export function normalizeCssCapitalPhone(rawPhone: string | undefined, country: string | undefined): string | null {
  const trimmed = rawPhone?.trim()
  if (!trimmed) return null
  const compact = trimmed.replace(/[\s().-]+/g, "")
  if (/^\+[1-9]\d{7,15}$/.test(compact)) {
    return compact
  }
  if (country) {
    return toE164Phone(trimmed, country)
  }
  return null
}

export type CssCapitalCheckoutInput = {
  orderNumber: string
  amountCents: number
  email: string
  phone: string
  country?: string
  customerIp?: string | null
  customerId?: string | null
}

export type CssCapitalCheckoutResult = {
  sessionId: string
  paymentId: string
  redirectUrl: string
  chargedAmountCents: number
}

async function cssFetchJson<T>(path: string, init: RequestInit, timeoutMs = 25_000): Promise<T> {
  const response = await fetch(`${apiBase()}${path}`, {
    ...init,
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
      `CSS Capital API ${response.status} on ${path}: ${typeof parsed === "string" ? parsed.slice(0, 300) : JSON.stringify(parsed).slice(0, 300)}`,
    )
  }
  return parsed as T
}

/**
 * Flow A — Checkout link:
 * 1. POST /api/v1/payments/session with api_key -> session_id
 * 2. POST /api/v1/payments/process with payment_method="card_checkout" -> payment_id + redirect_url
 */
export async function createCssCapitalCheckout(
  input: CssCapitalCheckoutInput,
): Promise<CssCapitalCheckoutResult> {
  const key = apiKey()
  if (!key) {
    throw new Error("CSS_CAPITAL_API_KEY is not configured")
  }
  if (!Number.isFinite(input.amountCents) || input.amountCents <= 0) {
    throw new Error("Invalid payment amount")
  }
  const phone = normalizeCssCapitalPhone(input.phone, input.country)
  if (!phone) {
    throw new Error("Valid E.164 customer phone is required for CSS Capital")
  }

  const sessionRes = await cssFetchJson<{
    session_id?: string
    id?: string
    status?: string
  }>("/api/v1/payments/session", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": key,
    },
    body: JSON.stringify({ api_key: key }),
  })

  const sessionId = sessionRes.session_id || sessionRes.id
  if (!sessionId) {
    throw new Error("CSS Capital /session did not return session_id")
  }

  const amount = Number((input.amountCents / 100).toFixed(2))
  const processRes = await cssFetchJson<{
    payment_id?: string
    id?: string
    amount?: string | number
    redirect_url?: string
    payment_response?: {
      status?: string
      redirect_url?: string
      amount?: string | number
    }
  }>("/api/v1/payments/process", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": key,
    },
    body: JSON.stringify({
      session_id: sessionId,
      amount,
      currency: "EUR",
      payment_method: "card_checkout",
      customer_phone: phone,
      payment_metadata: {
        customer_ip: input.customerIp || "127.0.0.1",
        customer_id: input.customerId || input.orderNumber,
        email: input.email,
        order_number: input.orderNumber,
      },
    }),
  })

  const paymentId = processRes.payment_id || processRes.id
  const redirectUrl = processRes.payment_response?.redirect_url || processRes.redirect_url
  if (!paymentId || !redirectUrl) {
    throw new Error("CSS Capital /process did not return payment_id and redirect_url")
  }

  let parsedUrl: URL
  try {
    parsedUrl = new URL(redirectUrl)
  } catch {
    throw new Error("CSS Capital returned an invalid redirect_url")
  }
  if (parsedUrl.protocol !== "https:") {
    throw new Error("CSS Capital redirect_url must use https")
  }

  const chargedAmountCents =
    parseAmountToCents(processRes.amount ?? processRes.payment_response?.amount) ?? input.amountCents

  return {
    sessionId,
    paymentId,
    redirectUrl,
    chargedAmountCents,
  }
}

export type CssCapitalStatusResponse = {
  paymentId: string
  status: string
  amountCents: number | null
  currency: string | null
  transactionId: string | null
  failureReason: string | null
}

function parseAmountToCents(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.round(raw * 100)
  }
  if (typeof raw === "string" && raw.trim()) {
    const parsed = Number(raw.trim())
    if (Number.isFinite(parsed)) {
      return Math.round(parsed * 100)
    }
  }
  return null
}

export async function getCssCapitalPaymentStatus(
  paymentId: string,
): Promise<CssCapitalStatusResponse> {
  const key = apiKey()
  if (!key) {
    throw new Error("CSS_CAPITAL_API_KEY is not configured")
  }

  const data = await cssFetchJson<{
    payment_id?: string
    id?: string
    status?: string
    amount?: string | number
    currency?: string
    transaction_id?: string
    error?: string
    message?: string
    failure_reason?: string
  }>(`/api/v1/payments/${encodeURIComponent(paymentId)}/status`, {
    method: "GET",
    headers: {
      "X-API-Key": key,
    },
  })

  return {
    paymentId: data.payment_id || data.id || paymentId,
    status: String(data.status || "pending").toLowerCase(),
    amountCents: parseAmountToCents(data.amount),
    currency: typeof data.currency === "string" ? data.currency.toUpperCase() : null,
    transactionId: typeof data.transaction_id === "string" ? data.transaction_id : null,
    failureReason: data.failure_reason || data.error || data.message || null,
  }
}

export async function applyCssCapitalStatusToOrder(
  order: OrderWithItems,
  paymentId: string,
): Promise<OrderWithItems> {
  if (PAID_STATUSES.has(order.status)) {
    return order
  }
  if (!cssCapitalConfigured()) {
    return order
  }

  const verified = await getCssCapitalPaymentStatus(paymentId)
  const notesUpdate: Record<string, string | undefined> = {
    css_capital_payment_id: paymentId,
    css_capital_last_status: verified.status,
  }
  if (verified.transactionId) {
    notesUpdate.css_capital_transaction_id = verified.transactionId
  }

  if (verified.status === "completed") {
    const existingNotes = parseOrderNotes(order.notes)
    const expectedFromProvider = Number(existingNotes.css_capital_expected_cents)
    const expectedCents =
      Number.isFinite(expectedFromProvider) && expectedFromProvider > 0
        ? expectedFromProvider
        : order.totalCents
    const currencyMatches = !verified.currency || verified.currency === order.currency.toUpperCase()
    const amountMatches =
      verified.amountCents === null || Math.abs(verified.amountCents - expectedCents) <= 1

    if (!currencyMatches || !amountMatches) {
      console.error("[v0] CSS Capital amount/currency mismatch:", {
        orderNumber: order.orderNumber,
        expectedCents,
        gotCents: verified.amountCents,
        expectedCurrency: order.currency,
        gotCurrency: verified.currency,
      })
      await mergeOrderNotes(order.id, {
        ...notesUpdate,
        css_capital_declined_reason: "amount_or_currency_mismatch",
      })
      return (await getOrderById(order.id)) ?? order
    }

    await mergeOrderNotes(order.id, {
      ...notesUpdate,
      css_capital_declined_reason: undefined,
    })
    await updateOrderStatus(order.id, "paid")
    return (await getOrderById(order.id)) ?? order
  }

  if (verified.status === "failed") {
    const existingNotes = parseOrderNotes(order.notes)
    const alreadyNotified = existingNotes.css_capital_last_status === "failed"
    await mergeOrderNotes(order.id, {
      ...notesUpdate,
      css_capital_declined_reason: verified.failureReason || "payment_failed",
    })
    if (!alreadyNotified) {
      notifyCardDeclined(order, verified.failureReason || "CSS Capital payment failed", paymentId).catch((err) => {
        console.error("[v0] CSS Capital decline notification failed:", err)
      })
    }
    return (await getOrderById(order.id)) ?? order
  }

  await mergeOrderNotes(order.id, notesUpdate)
  return (await getOrderById(order.id)) ?? order
}

export async function syncCssCapitalOrderStatus(order: OrderWithItems): Promise<OrderWithItems> {
  if (order.paymentMethod !== "css_capital" || PAID_STATUSES.has(order.status)) {
    return order
  }
  const notes = parseOrderNotes(order.notes)
  const paymentId = notes.css_capital_payment_id?.trim()
  if (!paymentId) return order
  try {
    return await applyCssCapitalStatusToOrder(order, paymentId)
  } catch (err) {
    console.error("[v0] CSS Capital status sync failed:", err)
    return order
  }
}

export async function handleCssCapitalWebhook(payload: {
  payment_id?: string
  status?: string
}): Promise<{ handled: boolean; orderNumber?: string; status?: string }> {
  const paymentId = typeof payload.payment_id === "string" ? payload.payment_id.trim() : ""
  if (!paymentId || !/^[A-Za-z0-9_-]{4,128}$/.test(paymentId)) {
    return { handled: false }
  }

  const safePattern = `%css_capital_payment_id=${paymentId.replace(/[%_\\]/g, "\\$&")}%`
  const candidates = await db
    .select({ id: orders.id, notes: orders.notes })
    .from(orders)
    .where(and(eq(orders.paymentMethod, "css_capital"), like(orders.notes, safePattern)))
    .orderBy(desc(orders.createdAt))
    .limit(5)

  const match = candidates.find((row) => parseOrderNotes(row.notes).css_capital_payment_id === paymentId)
  if (!match) {
    return { handled: false }
  }

  const order = await getOrderById(match.id)
  if (!order) {
    return { handled: false }
  }

  // Always verify status directly against CSS Capital API rather than trusting raw webhook body.
  const updated = await applyCssCapitalStatusToOrder(order, paymentId)
  return {
    handled: true,
    orderNumber: updated.orderNumber,
    status: updated.status,
  }
}

export async function syncPendingCssCapitalOrders(): Promise<{
  checked: number
  paid: number
}> {
  if (!cssCapitalConfigured()) return { checked: 0, paid: 0 }

  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
  const pendingRows = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.paymentMethod, "css_capital"),
        eq(orders.status, "awaiting_payment"),
        gte(orders.createdAt, since),
      ),
    )
    .orderBy(desc(orders.createdAt))
    .limit(30)

  let checked = 0
  let paid = 0
  for (const row of pendingRows) {
    const order = await getOrderById(row.id)
    if (!order) continue
    checked++
    const updated = await syncCssCapitalOrderStatus(order)
    if (updated.status === "paid") {
      paid++
    }
  }
  return { checked, paid }
}
