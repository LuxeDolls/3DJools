import "server-only"

import { createCipheriv, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto"
import { and, desc, eq, like } from "drizzle-orm"
import { db } from "@/lib/db"
import { orders } from "@/lib/db/schema"
import { SITE_ORIGIN } from "@/lib/catalog/image-urls"
import { localizedPath } from "@/lib/i18n/paths"
import type { Locale } from "@/lib/i18n/config"
import {
  getOrderByOrderNumber,
  mergeOrderNotes,
  updateOrderStatus,
  type OrderWithItems,
} from "@/lib/orders/queries"
import { parseOrderNotes } from "@/lib/orders/notes"
import { notifyCardDeclined } from "@/lib/notifications/admin"

export const REDSYS_CHECKOUT_ENABLED = false

export const REDSYS_SIGNATURE_VERSION = "HMAC_SHA512_V2"
const REDSYS_ORDER_RE = /^[0-9]{4}[a-zA-Z0-9]{0,8}$/
const REDSYS_MERCHANT_CODE_RE = /^\d{9}$/
const REDSYS_TERMINAL_RE = /^\d{1,3}$/
const REDSYS_KEY_RE = /^[!-~]+$/
const PAID_STATUSES = new Set(["paid", "processing", "shipped", "delivered", "partially_paid"])

const REDSYS_REDIRECT_URLS = {
  test: "https://sis-t.redsys.es:25443/sis/realizarPago",
  production: "https://sis.redsys.es/sis/realizarPago",
} as const

const REDSYS_CONSUMER_LANGUAGES: Record<Locale, string> = {
  es: "001",
  en: "002",
  fr: "004",
  de: "005",
  nl: "006",
  it: "007",
}

export type RedsysEnv = "test" | "production"

export type RedsysConfig = {
  env: RedsysEnv
  merchantCode: string
  terminal: string
  currency: string
  signingKey: string
  redirectUrl: string
}

export type RedsysEnvelope = {
  Ds_SignatureVersion: string
  Ds_MerchantParameters: string
  Ds_Signature: string
}

export type RedsysExpectedTransaction = {
  DS_MERCHANT_ORDER: string
  DS_MERCHANT_MERCHANTCODE: string
  DS_MERCHANT_TERMINAL: string
  DS_MERCHANT_TRANSACTIONTYPE: string
  DS_MERCHANT_AMOUNT: string
  DS_MERCHANT_CURRENCY: string
}

export type RedsysSaleState =
  | "AUTHORIZED"
  | "NOT_AUTHORIZED"
  | "CONFIGURATION"
  | "CHALLENGE"
  | "SCA_REQUIRED"
  | "RECONCILE"

function getRedsysConfig(): RedsysConfig | null {
  const merchantCode = process.env.REDSYS_MERCHANT_CODE?.trim() ?? ""
  const terminal = process.env.REDSYS_TERMINAL?.trim() ?? ""
  const signingKey = process.env.REDSYS_SIGNING_KEY?.trim() ?? ""
  const currency = (process.env.REDSYS_CURRENCY?.trim() || "978").replace(/\D/g, "")

  if (
    !REDSYS_MERCHANT_CODE_RE.test(merchantCode) ||
    !REDSYS_TERMINAL_RE.test(terminal) ||
    !REDSYS_KEY_RE.test(signingKey) ||
    !/^\d{3}$/.test(currency)
  ) {
    return null
  }

  const rawEnv = process.env.REDSYS_ENV?.trim().toLowerCase()
  let env: RedsysEnv
  if (rawEnv === "test" || rawEnv === "sandbox") {
    env = "test"
  } else if (rawEnv === "production" || rawEnv === "live" || rawEnv === "prod") {
    env = "production"
  } else {
    // Public Redsys simulator FUC defaults to test; all other merchant codes default to production.
    env = merchantCode === "999008881" ? "test" : "production"
  }

  return {
    env,
    merchantCode,
    terminal,
    currency,
    signingKey,
    redirectUrl: REDSYS_REDIRECT_URLS[env],
  }
}

export function redsysConfigured(): boolean {
  return getRedsysConfig() !== null
}

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

/** 12-char alphanumeric order ID starting with 4 digits (Redsys convention). */
export function generateRedsysOrderId(): string {
  return String(randomInt(1000, 10000)) + randomBytes(4).toString("hex").toUpperCase()
}

export function signRedsys(encodedParams: string, redsysOrderId: string, terminalKey: string): string {
  check(typeof redsysOrderId === "string" && REDSYS_ORDER_RE.test(redsysOrderId), "Missing or invalid Redsys order ID")
  check(typeof terminalKey === "string" && REDSYS_KEY_RE.test(terminalKey), "Missing or invalid Redsys signing key")
  const key = Buffer.from(terminalKey.slice(0, 16).padEnd(16, "0"), "ascii")
  const aes = createCipheriv("aes-128-cbc", key, Buffer.alloc(16))
  const diversified = Buffer.concat([aes.update(redsysOrderId, "ascii"), aes.final()]).toString("base64")
  return createHmac("sha512", diversified).update(encodedParams, "ascii").digest("base64url")
}

export function packRedsysRequest(
  request: Record<string, string>,
  terminalKey: string,
): RedsysEnvelope {
  const data = Buffer.from(JSON.stringify(request), "utf8").toString("base64url")
  return {
    Ds_SignatureVersion: REDSYS_SIGNATURE_VERSION,
    Ds_MerchantParameters: data,
    Ds_Signature: signRedsys(data, request.DS_MERCHANT_ORDER ?? "", terminalKey),
  }
}

function decodeBase64UrlStrict(value: unknown): Buffer {
  check(
    typeof value === "string" &&
      value.length > 0 &&
      value.length <= 65536 &&
      /^[A-Za-z0-9_-]+={0,2}$/.test(value),
    "Invalid Base64URL field",
  )
  const bytes = Buffer.from(value, "base64url")
  const plain = bytes.toString("base64url")
  const padded = plain.padEnd(Math.ceil(plain.length / 4) * 4, "=")
  check(value === plain || value === padded, "Noncanonical Base64URL encoding")
  return bytes
}

function equalDigits(a: unknown, b: unknown, limit: number): boolean {
  const ok = (x: unknown): x is string => typeof x === "string" && x.length <= limit && /^\d+$/.test(x)
  return ok(a) && ok(b) && BigInt(a) === BigInt(b)
}

export function decodeRedsysMerchantParametersUnsafe(encoded: unknown): Record<string, unknown> {
  const bytes = decodeBase64UrlStrict(encoded)
  const decoded = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown
  check(decoded && typeof decoded === "object" && !Array.isArray(decoded), "Invalid Ds_MerchantParameters JSON")
  return decoded as Record<string, unknown>
}

export function verifyRedsysEnvelope(
  envelope: Record<string, unknown>,
  expected: RedsysExpectedTransaction,
  terminalKey: string,
): Record<string, unknown> {
  check(
    envelope &&
      !Object.hasOwn(envelope, "errorCode") &&
      envelope.Ds_SignatureVersion === REDSYS_SIGNATURE_VERSION,
    "Technical error or unexpected signature version",
  )
  const encoded = envelope.Ds_MerchantParameters
  const bytes = decodeBase64UrlStrict(encoded)
  const mac = decodeBase64UrlStrict(envelope.Ds_Signature)
  const computed = Buffer.from(
    signRedsys(encoded as string, expected.DS_MERCHANT_ORDER, terminalKey),
    "base64url",
  )
  check(mac.length === computed.length && timingSafeEqual(mac, computed), "Invalid Redsys signature")

  const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as Record<string, unknown>
  check(data && data.Ds_Order === expected.DS_MERCHANT_ORDER, "Redsys order mismatch")
  check(
    typeof data.Ds_MerchantCode === "string" &&
      REDSYS_MERCHANT_CODE_RE.test(data.Ds_MerchantCode) &&
      data.Ds_MerchantCode === expected.DS_MERCHANT_MERCHANTCODE,
    "Redsys merchant mismatch",
  )
  check(equalDigits(data.Ds_Terminal, expected.DS_MERCHANT_TERMINAL, 3), "Redsys terminal mismatch")
  check(
    typeof data.Ds_TransactionType === "string" &&
      data.Ds_TransactionType === expected.DS_MERCHANT_TRANSACTIONTYPE,
    "Redsys transaction type mismatch",
  )
  return data
}

export function classifyRedsysSaleState(
  envelope: Record<string, unknown>,
  expected: RedsysExpectedTransaction,
  terminalKey: string,
): { state: RedsysSaleState; data: Record<string, unknown> } {
  check(expected.DS_MERCHANT_TRANSACTIONTYPE === "0", "Expected a Redsys sale (type 0)")
  const d = verifyRedsysEnvelope(envelope, expected, terminalKey)
  const emv = d.Ds_EMV3DS as Record<string, unknown> | undefined
  const phase = typeof emv?.threeDSInfo === "string" ? emv.threeDSInfo : undefined
  if (phase === "CardConfiguration") return { state: "CONFIGURATION", data: d }
  if (phase === "ChallengeRequest") return { state: "CHALLENGE", data: d }
  if (d.Ds_Response === "0195") return { state: "SCA_REQUIRED", data: d }
  if (d.Ds_Response === "9998" || d.Ds_Response === "9999") return { state: "RECONCILE", data: d }

  check(typeof d.Ds_Response === "string" && /^\d{4}$/.test(d.Ds_Response), "Missing or invalid Ds_Response")
  check(
    equalDigits(d.Ds_Amount, expected.DS_MERCHANT_AMOUNT, 12) && BigInt(d.Ds_Amount as string) > BigInt(0),
    "Redsys amount mismatch",
  )
  check(
    typeof d.Ds_Currency === "string" &&
      /^\d{3}$/.test(d.Ds_Currency) &&
      d.Ds_Currency === expected.DS_MERCHANT_CURRENCY,
    "Redsys currency mismatch",
  )
  if (d.Ds_EMV3DS != null || d.Ds_ErrorCode) return { state: "RECONCILE", data: d }
  return {
    state: /^00\d\d$/.test(d.Ds_Response) ? "AUTHORIZED" : "NOT_AUTHORIZED",
    data: d,
  }
}

export function appendRedsysOrderId(existing: string | undefined, nextId: string): string {
  const list = (existing ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
  if (!list.includes(nextId)) list.push(nextId)
  return list.slice(-10).join(",")
}

function getRedirectTokenSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET?.trim() || process.env.REDSYS_SIGNING_KEY?.trim()
  if (!secret) throw new Error("Missing signing secret for Redsys redirect bridge")
  return secret
}

/** Builds a short-lived signed internal URL that renders the auto-submitting POST form to Redsys. */
export function buildRedsysBridgeUrl(params: {
  orderNumber: string
  redsysOrderId: string
  locale: Locale
}): string {
  const exp = Math.floor(Date.now() / 1000) + 30 * 60
  const payload = `${params.orderNumber}|${params.redsysOrderId}|${params.locale}|${exp}`
  const sig = createHmac("sha256", getRedirectTokenSecret()).update(`redsys-bridge:${payload}`).digest("base64url")
  const qs = new URLSearchParams({
    order: params.orderNumber,
    rid: params.redsysOrderId,
    locale: params.locale,
    exp: String(exp),
    sig,
  })
  return `/api/payments/redsys/redirect?${qs.toString()}`
}

export function verifyRedsysBridgeParams(params: {
  orderNumber: string
  redsysOrderId: string
  locale: string
  exp: string
  sig: string
}): boolean {
  if (!params.orderNumber || !REDSYS_ORDER_RE.test(params.redsysOrderId) || !params.sig) return false
  const expNum = Number(params.exp)
  if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) return false
  let secret: string
  try {
    secret = getRedirectTokenSecret()
  } catch {
    return false
  }
  const payload = `${params.orderNumber}|${params.redsysOrderId}|${params.locale}|${params.exp}`
  const expectedSig = createHmac("sha256", secret).update(`redsys-bridge:${payload}`).digest("base64url")
  const a = Buffer.from(expectedSig, "utf8")
  const b = Buffer.from(params.sig, "utf8")
  return a.length === b.length && timingSafeEqual(a, b)
}

export type RedsysRedirectFormPayload = {
  actionUrl: string
  envelope: RedsysEnvelope
  redsysOrderId: string
}

export function buildRedsysRedirectForm(input: {
  orderNumber: string
  redsysOrderId: string
  amountCents: number
  locale: Locale
  productDescription?: string
}): RedsysRedirectFormPayload {
  const config = getRedsysConfig()
  if (!config) throw new Error("Redsys is not configured")
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    throw new Error("Invalid Redsys payment amount")
  }

  const orderPath = localizedPath(input.locale, `/order/${encodeURIComponent(input.orderNumber)}`)
  const notifyUrl = process.env.REDSYS_NOTIFY_URL?.trim() || `${SITE_ORIGIN}/api/payments/redsys/notify`
  const urlOk = `${SITE_ORIGIN}${orderPath}?card=return`
  const urlKo = `${SITE_ORIGIN}${orderPath}?card=failed`

  const description = (input.productDescription || `Order ${input.orderNumber}`)
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 125)

  const request: Record<string, string> = {
    DS_MERCHANT_ORDER: input.redsysOrderId,
    DS_MERCHANT_MERCHANTCODE: config.merchantCode,
    DS_MERCHANT_TERMINAL: config.terminal,
    DS_MERCHANT_TRANSACTIONTYPE: "0",
    DS_MERCHANT_AMOUNT: String(input.amountCents),
    DS_MERCHANT_CURRENCY: config.currency,
    DS_MERCHANT_MERCHANTURL: notifyUrl,
    DS_MERCHANT_URLOK: urlOk,
    DS_MERCHANT_URLKO: urlKo,
    DS_MERCHANT_CONSUMERLANGUAGE: REDSYS_CONSUMER_LANGUAGES[input.locale] ?? "002",
    DS_MERCHANT_PRODUCTDESCRIPTION: description || `Order ${input.orderNumber}`,
  }

  const envelope = packRedsysRequest(request, config.signingKey)
  return {
    actionUrl: config.redirectUrl,
    envelope,
    redsysOrderId: input.redsysOrderId,
  }
}

async function findOrderByRedsysOrderId(redsysOrderId: string): Promise<OrderWithItems | null> {
  if (!REDSYS_ORDER_RE.test(redsysOrderId)) return null
  const candidates = await db
    .select({ orderNumber: orders.orderNumber, notes: orders.notes })
    .from(orders)
    .where(and(eq(orders.paymentMethod, "redsys"), like(orders.notes, `%${redsysOrderId}%`)))
    .orderBy(desc(orders.createdAt))
    .limit(10)

  for (const row of candidates) {
    const notes = parseOrderNotes(row.notes)
    const ids = (notes.redsys_order_ids ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
    if (ids.includes(redsysOrderId) || notes.redsys_last_order_id === redsysOrderId) {
      return getOrderByOrderNumber(row.orderNumber)
    }
  }
  return null
}

export async function handleRedsysNotification(envelope: Record<string, unknown>): Promise<{
  ok: true
  state: RedsysSaleState
  orderNumber: string
}> {
  const config = getRedsysConfig()
  if (!config) throw new Error("Redsys is not configured")

  const untrusted = decodeRedsysMerchantParametersUnsafe(envelope.Ds_MerchantParameters)
  const redsysOrderId = typeof untrusted.Ds_Order === "string" ? untrusted.Ds_Order.trim() : ""
  if (!REDSYS_ORDER_RE.test(redsysOrderId)) {
    throw new Error("Missing or invalid Ds_Order in Redsys notification")
  }

  const order = await findOrderByRedsysOrderId(redsysOrderId)
  if (!order) {
    throw new Error(`No order found for Redsys order ID ${redsysOrderId}`)
  }

  const expected: RedsysExpectedTransaction = {
    DS_MERCHANT_ORDER: redsysOrderId,
    DS_MERCHANT_MERCHANTCODE: config.merchantCode,
    DS_MERCHANT_TERMINAL: config.terminal,
    DS_MERCHANT_TRANSACTIONTYPE: "0",
    DS_MERCHANT_AMOUNT: String(order.totalCents),
    DS_MERCHANT_CURRENCY: config.currency,
  }

  const { state, data } = classifyRedsysSaleState(envelope, expected, config.signingKey)
  const responseCode = typeof data.Ds_Response === "string" ? data.Ds_Response : ""
  const authCode = typeof data.Ds_AuthorisationCode === "string" ? data.Ds_AuthorisationCode.trim() : ""

  if (state === "AUTHORIZED") {
    await mergeOrderNotes(order.id, {
      redsys_last_status: "paid",
      redsys_response_code: responseCode || undefined,
      redsys_auth_code: authCode || undefined,
      redsys_declined_reason: undefined,
    })
    if (!PAID_STATUSES.has(order.status)) {
      await updateOrderStatus(order.id, "paid")
    }
    return { ok: true, state, orderNumber: order.orderNumber }
  }

  if (state === "NOT_AUTHORIZED") {
    const reason = responseCode ? `Redsys response ${responseCode}` : "Card payment declined"
    await mergeOrderNotes(order.id, {
      redsys_last_status: "failed",
      redsys_response_code: responseCode || undefined,
      redsys_declined_reason: reason,
    })
    if (!PAID_STATUSES.has(order.status)) {
      await notifyCardDeclined(order, reason, `redsys:${redsysOrderId}:${responseCode || "declined"}`).catch((err) =>
        console.error("[v0] Redsys decline notice failed:", err),
      )
    }
    return { ok: true, state, orderNumber: order.orderNumber }
  }

  await mergeOrderNotes(order.id, {
    redsys_last_status: state.toLowerCase(),
    redsys_response_code: responseCode || undefined,
  })
  return { ok: true, state, orderNumber: order.orderNumber }
}
