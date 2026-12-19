import "server-only"

import { and, desc, eq, gte, like, or } from "drizzle-orm"
import { db } from "@/lib/db"
import { orders } from "@/lib/db/schema"
import { SITE_ORIGIN, storefrontImageUrl } from "@/lib/catalog/image-urls"
import { localizedPath } from "@/lib/i18n/paths"
import type { Locale } from "@/lib/i18n/config"
import {
  getOrderById,
  mergeOrderNotes,
  updateOrderStatus,
  type OrderWithItems,
} from "@/lib/orders/queries"
import { parseOrderNotes } from "@/lib/orders/notes"
import { notifyCardDeclined } from "@/lib/notifications/admin"
import { countryCode as lookupCountryCode } from "@/lib/payments/country-codes"

export const ONIPAY_CHECKOUT_ENABLED = false

const DEFAULT_API_BASE = "https://onipay.net/api"
const PAID_STATUSES = new Set(["paid", "processing", "shipped", "delivered", "partially_paid"])

function apiBase(): string {
  return (process.env.ONIPAY_API_URL || DEFAULT_API_BASE).trim().replace(/\/+$/, "")
}

function apiKey(): string | null {
  const key = process.env.ONIPAY_API_KEY?.trim()
  return key || null
}

export function onipayConfigured(): boolean {
  return Boolean(apiKey())
}

function isLiveKey(key: string): boolean {
  return key.startsWith("sk_live_")
}

export type OnipayBillingAddress = {
  country?: string | null
  streetLine1?: string | null
  streetLine2?: string | null
  city?: string | null
  region?: string | null
  postcode?: string | null
}

export type OnipayCheckoutInput = {
  orderNumber: string
  providerOrderId?: string
  amountCents: number
  currency?: string
  email: string
  customerName?: string | null
  billingAddress?: OnipayBillingAddress | null
  locale: Locale
  productName?: string
  productImage?: string | null
}

const BRAND_CUSTOM_COLOR = "#2854E6"
const BRAND_BACKGROUND_COLOR = "#F5F7FA"
const BRAND_BUTTON_TEXT_COLOR = "#FFFFFF"
const BRAND_CLIENT_LOGO = `${SITE_ORIGIN}/apple-icon.png`

function resolveHttpsImageUrl(image: string | null | undefined): string | undefined {
  const normalized = storefrontImageUrl(image)
  if (!normalized) return undefined
  const absolute = normalized.startsWith("/") ? `${SITE_ORIGIN}${normalized}` : normalized
  if (absolute.length > 2048) return undefined
  try {
    const u = new URL(absolute)
    return u.protocol === "https:" ? u.toString() : undefined
  } catch {
    return undefined
  }
}

function hasCompletePrefill(
  email: string,
  customerName: string | undefined,
  billingAddress: Record<string, string> | undefined,
): boolean {
  if (!email || !customerName || customerName.length < 2 || !billingAddress) return false
  return Boolean(
    billingAddress.countryCode &&
      billingAddress.streetLine1 &&
      billingAddress.city &&
      billingAddress.postcode,
  )
}

function resolveIso2Country(country: string | null | undefined): string | null {
  const trimmed = country?.trim()
  if (!trimmed) return null
  const mapped = lookupCountryCode(trimmed)
  if (mapped) return mapped
  if (/^[A-Za-z]{2}$/.test(trimmed)) return trimmed.toUpperCase()
  return null
}

function buildBillingAddress(input: OnipayBillingAddress | null | undefined): Record<string, string> | undefined {
  if (!input) return undefined
  const out: Record<string, string> = {}
  const iso2 = resolveIso2Country(input.country)
  if (iso2) out.countryCode = iso2
  const streetLine1 = input.streetLine1?.trim()
  if (streetLine1) out.streetLine1 = streetLine1.slice(0, 200)
  const streetLine2 = input.streetLine2?.trim()
  if (streetLine2) out.streetLine2 = streetLine2.slice(0, 200)
  const city = input.city?.trim()
  if (city) out.city = city.slice(0, 100)
  const region = input.region?.trim()
  if (region) out.region = region.slice(0, 100)
  const postcode = input.postcode?.trim()
  if (postcode) out.postcode = postcode.slice(0, 32)
  return Object.keys(out).length > 0 ? out : undefined
}

export type OnipayCheckoutResult = {
  token: string
  redirectUrl: string
  providerOrderId: string
  mode: string | null
}

async function onipayFetchJson<T>(path: string, init: RequestInit, timeoutMs = 25_000): Promise<T> {
  const key = apiKey()
  if (!key) {
    throw new Error("ONIPAY_API_KEY is not configured")
  }
  const response = await fetch(`${apiBase()}${path}`, {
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
      `OniPay API ${response.status} on ${path}: ${typeof parsed === "string" ? parsed.slice(0, 300) : JSON.stringify(parsed).slice(0, 300)}`,
    )
  }
  return parsed as T
}

export async function createOnipayCheckout(
  input: OnipayCheckoutInput,
): Promise<OnipayCheckoutResult> {
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    throw new Error("Invalid OniPay payment amount")
  }

  const providerOrderId = input.providerOrderId?.trim() || input.orderNumber
  const orderPath = localizedPath(input.locale, `/order/${encodeURIComponent(input.orderNumber)}`)
  const successUrl = `${SITE_ORIGIN}${orderPath}?card=return`
  const cancelUrl = `${SITE_ORIGIN}${orderPath}?card=cancelled`

  const customerEmail = input.email.trim()
  const customerName = input.customerName?.trim()
  const billingAddress = buildBillingAddress(input.billingAddress)
  const productImage = resolveHttpsImageUrl(input.productImage)
  const canExplicitPrefill = hasCompletePrefill(customerEmail, customerName, billingAddress)

  const baseBody: Record<string, unknown> = {
    amount: input.amountCents,
    currency: (input.currency || "EUR").toUpperCase(),
    productName: input.productName?.slice(0, 120) || `Order ${input.orderNumber}`,
    orderId: providerOrderId,
    customerEmail,
    successUrl,
    cancelUrl,
    customColor: BRAND_CUSTOM_COLOR,
    backgroundColor: BRAND_BACKGROUND_COLOR,
    buttonTextColor: BRAND_BUTTON_TEXT_COLOR,
    clientLogo: BRAND_CLIENT_LOGO,
    notes: `3DEureka ${input.orderNumber}`,
  }
  if (productImage) baseBody.productImage = productImage
  if (customerName) baseBody.customerName = customerName.slice(0, 120)
  if (billingAddress) baseBody.billingAddress = billingAddress

  type CreateCheckoutResponse = {
    success?: boolean
    token?: string
    url?: string
    orderId?: string
    mode?: string
    error?: string
  }

  let res: CreateCheckoutResponse
  if (canExplicitPrefill) {
    try {
      res = await onipayFetchJson<CreateCheckoutResponse>("/checkout/create.php", {
        method: "POST",
        body: JSON.stringify({ ...baseBody, prefillCustomer: true }),
      })
    } catch (err) {
      // OniPay returns HTTP 400 if any field fails strict prefill validation;
      // fall back to sending the same billingAddress without forcing prefillCustomer.
      const msg = err instanceof Error ? err.message : ""
      if (!msg.includes("OniPay API 400")) throw err
      res = await onipayFetchJson<CreateCheckoutResponse>("/checkout/create.php", {
        method: "POST",
        body: JSON.stringify(baseBody),
      })
    }
  } else {
    res = await onipayFetchJson<CreateCheckoutResponse>("/checkout/create.php", {
      method: "POST",
      body: JSON.stringify(baseBody),
    })
  }

  if (res.success === false || !res.url) {
    throw new Error(`OniPay /checkout/create.php failed: ${res.error || "missing url"}`)
  }

  let parsedUrl: URL
  try {
    parsedUrl = new URL(res.url)
  } catch {
    throw new Error("OniPay returned an invalid checkout url")
  }
  if (parsedUrl.protocol !== "https:") {
    throw new Error("OniPay checkout url must use https")
  }

  return {
    token: res.token || "",
    redirectUrl: res.url,
    providerOrderId: res.orderId || providerOrderId,
    mode: typeof res.mode === "string" ? res.mode : null,
  }
}

export type OnipayStatusResponse = {
  paid: boolean
  status: string
  amountCents: number | null
  currency: string | null
  transactionId: string | null
  mode: string | null
  failureReason: string | null
}

function parseIntCents(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.round(raw)
  }
  if (typeof raw === "string" && raw.trim() && /^-?\d+$/.test(raw.trim())) {
    const parsed = Number(raw.trim())
    if (Number.isFinite(parsed)) return Math.round(parsed)
  }
  return null
}

export async function getOnipayTransactionStatus(
  providerOrderId: string,
): Promise<OnipayStatusResponse> {
  const data = await onipayFetchJson<{
    success?: boolean
    paid?: boolean
    status?: string
    mode?: string
    error?: string
    transaction?: {
      id?: string | number
      amount?: number | string
      currency?: string
      status?: string
      mode?: string
      test_mode?: boolean
      failure_reason?: string
      error?: string
      message?: string
    } | null
  }>(`/transactions.php?order_id=${encodeURIComponent(providerOrderId)}`, {
    method: "GET",
  })

  const tx = data.transaction ?? null
  const rawStatus = tx?.status ?? data.status ?? "pending"
  const status = String(rawStatus).trim().toLowerCase()
  const mode =
    typeof tx?.mode === "string"
      ? tx.mode.toLowerCase()
      : typeof data.mode === "string"
        ? data.mode.toLowerCase()
        : tx?.test_mode === true
          ? "test"
          : null

  return {
    paid: Boolean(data.paid) || status === "success",
    status,
    amountCents: parseIntCents(tx?.amount),
    currency: typeof tx?.currency === "string" ? tx.currency.toUpperCase() : null,
    transactionId: tx?.id !== undefined && tx?.id !== null ? String(tx.id) : null,
    mode,
    failureReason: tx?.failure_reason || tx?.error || tx?.message || data.error || null,
  }
}

export async function applyOnipayStatusToOrder(
  order: OrderWithItems,
  providerOrderId: string,
): Promise<OrderWithItems> {
  if (PAID_STATUSES.has(order.status)) {
    return order
  }
  const key = apiKey()
  if (!key) {
    return order
  }

  const verified = await getOnipayTransactionStatus(providerOrderId)
  const notesUpdate: Record<string, string | undefined> = {
    onipay_order_id: providerOrderId,
    onipay_last_status: verified.status,
  }
  if (verified.transactionId) {
    notesUpdate.onipay_transaction_id = verified.transactionId
  }

  if (verified.status === "success" && verified.paid) {
    const modeMismatch =
      isLiveKey(key) &&
      verified.mode !== null &&
      (verified.mode === "test" || verified.mode === "sandbox")
    const currencyMatches = !verified.currency || verified.currency === order.currency.toUpperCase()
    const amountMatches =
      verified.amountCents === null || Math.abs(verified.amountCents - order.totalCents) <= 1

    if (modeMismatch || !currencyMatches || !amountMatches) {
      console.error("[v0] OniPay verification mismatch:", {
        orderNumber: order.orderNumber,
        providerOrderId,
        expectedCents: order.totalCents,
        gotCents: verified.amountCents,
        expectedCurrency: order.currency,
        gotCurrency: verified.currency,
        mode: verified.mode,
      })
      await mergeOrderNotes(order.id, {
        ...notesUpdate,
        onipay_declined_reason: modeMismatch ? "test_mode_mismatch" : "amount_or_currency_mismatch",
      })
      return (await getOrderById(order.id)) ?? order
    }

    await mergeOrderNotes(order.id, {
      ...notesUpdate,
      onipay_declined_reason: undefined,
    })
    await updateOrderStatus(order.id, "paid")
    return (await getOrderById(order.id)) ?? order
  }

  if (verified.status === "failed") {
    const existingNotes = parseOrderNotes(order.notes)
    const alreadyNotified = existingNotes.onipay_last_status === "failed"
    await mergeOrderNotes(order.id, {
      ...notesUpdate,
      onipay_declined_reason: verified.failureReason || "payment_failed",
    })
    if (!alreadyNotified) {
      notifyCardDeclined(order, verified.failureReason || "OniPay payment failed", providerOrderId).catch((err) => {
        console.error("[v0] OniPay decline notification failed:", err)
      })
    }
    return (await getOrderById(order.id)) ?? order
  }

  await mergeOrderNotes(order.id, notesUpdate)
  return (await getOrderById(order.id)) ?? order
}

export async function syncOnipayOrderStatus(order: OrderWithItems): Promise<OrderWithItems> {
  if (order.paymentMethod !== "onipay" || PAID_STATUSES.has(order.status)) {
    return order
  }
  const notes = parseOrderNotes(order.notes)
  const providerOrderId = notes.onipay_order_id?.trim() || order.orderNumber
  try {
    return await applyOnipayStatusToOrder(order, providerOrderId)
  } catch (err) {
    console.error("[v0] OniPay status sync failed:", err)
    return order
  }
}

export async function handleOnipayWebhook(payload: {
  id?: string
  type?: string
  data?: Record<string, unknown>
}): Promise<{ handled: boolean; orderNumber?: string; status?: string }> {
  const data = payload.data && typeof payload.data === "object" ? payload.data : {}
  const rawOrderId = data.orderId ?? data.order_id ?? data.reference
  const providerOrderId = typeof rawOrderId === "string" ? rawOrderId.trim() : ""
  if (!providerOrderId || !/^[A-Za-z0-9._-]{4,128}$/.test(providerOrderId)) {
    return { handled: false }
  }

  const safePattern = `%onipay_order_id=${providerOrderId.replace(/[%_\\]/g, "\\$&")}%`
  const candidates = await db
    .select({ id: orders.id, orderNumber: orders.orderNumber, notes: orders.notes })
    .from(orders)
    .where(
      and(
        eq(orders.paymentMethod, "onipay"),
        or(eq(orders.orderNumber, providerOrderId), like(orders.notes, safePattern)),
      ),
    )
    .orderBy(desc(orders.createdAt))
    .limit(5)

  const match = candidates.find(
    (row) =>
      row.orderNumber === providerOrderId ||
      parseOrderNotes(row.notes).onipay_order_id === providerOrderId,
  )
  if (!match) {
    return { handled: false }
  }

  const order = await getOrderById(match.id)
  if (!order) {
    return { handled: false }
  }

  // Always verify payment state directly against OniPay's authenticated API.
  const updated = await applyOnipayStatusToOrder(order, providerOrderId)
  return {
    handled: true,
    orderNumber: updated.orderNumber,
    status: updated.status,
  }
}

export async function syncPendingOnipayOrders(): Promise<{
  checked: number
  paid: number
}> {
  if (!onipayConfigured()) return { checked: 0, paid: 0 }

  const since = new Date(Date.now() - 72 * 60 * 60 * 1000)
  const pending = await db
    .select({ id: orders.id })
    .from(orders)
    .where(
      and(
        eq(orders.paymentMethod, "onipay"),
        eq(orders.status, "awaiting_payment"),
        gte(orders.createdAt, since),
      ),
    )
    .orderBy(desc(orders.createdAt))
    .limit(50)

  let paid = 0
  for (const row of pending) {
    const order = await getOrderById(row.id)
    if (!order) continue
    const updated = await syncOnipayOrderStatus(order)
    if (updated.status === "paid") paid += 1
  }
  return { checked: pending.length, paid }
}
