import "server-only"

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { desc, eq } from "drizzle-orm"
import { db } from "@/lib/db"
import {
  paymentLinkRequests,
  storeSettings,
  type PaymentLinkHistoryEvent,
  type PaymentLinkRequestRow,
  type PaymentLinkStatus,
} from "@/lib/db/schema"
import { COMPANY } from "@/lib/company"
import { isLocale, type Locale } from "@/lib/i18n/config"
import { localizedPath } from "@/lib/i18n/paths"
import { formatEurLocale, getPaymentLinkCopy } from "@/lib/i18n/payment-link"
import {
  emailDetails,
  emailNotice,
  emailParagraph,
  emailSectionTitle,
  escapeEmailHtml,
  renderEmail,
  renderEmailButton,
} from "@/lib/email/layout"
import { sendEmail } from "@/lib/email/send"
import { sendTelegramNotification } from "@/lib/notifications/admin"
import {
  getOrderById,
  getOrderByOrderNumber,
  updateOrderStatus,
  type OrderWithItems,
} from "@/lib/orders/queries"
import { parseOrderNotes } from "@/lib/orders/notes"
import { generatePaymentLinkInvoicePdf } from "@/lib/payments/payment-link-pdf"
import {
  editPaymentLinkTelegramCards,
  getPaymentBotConfig,
  postPaymentLinkCard,
} from "@/lib/payments/payment-link-telegram"

export const PAYMENT_LINK_CHECKOUT_ENABLED = false

const SETTING_ENABLED_KEY = "payment_link_enabled"
const REQUEST_ID_RE = /^mtr_[a-z0-9]+$/
const ADMIN_EMAIL = COMPANY.email

// Simple in-memory rate limit for customer "I have paid" submissions (orderNumber / IP).
const reportRateLimit = new Map<string, number>()

export function generatePaymentLinkRequestId(): string {
  const ts = Date.now().toString(36)
  const rand = randomBytes(5).toString("hex")
  return `mtr_${ts}${rand}`
}

export async function isPaymentLinkEnabled(): Promise<boolean> {
  if (!PAYMENT_LINK_CHECKOUT_ENABLED) return false
  try {
    const [row] = await db
      .select()
      .from(storeSettings)
      .where(eq(storeSettings.key, SETTING_ENABLED_KEY))
      .limit(1)
    if (!row) return true
    return row.value === "true"
  } catch {
    return true
  }
}

export async function setPaymentLinkEnabled(enabled: boolean): Promise<void> {
  await db
    .insert(storeSettings)
    .values({
      key: SETTING_ENABLED_KEY,
      value: enabled ? "true" : "false",
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: storeSettings.key,
      set: { value: enabled ? "true" : "false", updatedAt: new Date() },
    })
}

export function validatePaymentLinkUrl(raw: unknown): { ok: true; url: string } | { ok: false; error: string } {
  if (typeof raw !== "string") return { ok: false, error: "URL must be a string" }
  const trimmed = raw.trim()
  if (trimmed.length < 1 || trimmed.length > 2000) {
    return { ok: false, error: "URL length must be between 1 and 2000 characters" }
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, error: "Invalid URL format" }
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Only HTTPS URLs are allowed" }
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: "URL must not contain credentials" }
  }
  if (!parsed.hostname.includes(".")) {
    return { ok: false, error: "URL hostname must contain a domain dot" }
  }
  return { ok: true, url: parsed.href }
}

function getOpenSigningSecret(): string {
  const dedicated = process.env.PAYMENT_LINK_OPEN_SECRET?.trim()
  if (dedicated) return dedicated
  const authSecret = process.env.BETTER_AUTH_SECRET?.trim()
  if (authSecret) return authSecret
  const webhookSecret = getPaymentBotConfig().webhookSecret
  if (webhookSecret) return webhookSecret
  throw new Error("PAYMENT_LINK_OPEN_SECRET (or BETTER_AUTH_SECRET) is required to sign payment tracking links")
}

export function buildPaymentLinkTrackingUrl(requestId: string): string {
  const secret = getOpenSigningSecret()
  const payload = Buffer.from(requestId, "utf8").toString("base64url")
  const sig = createHmac("sha256", secret).update(`payment-link-open:${requestId}`).digest("base64url")
  return `${COMPANY.url}/api/payments/payment-link/open?token=${encodeURIComponent(`${payload}.${sig}`)}`
}

export function verifyPaymentLinkTrackingToken(token: string | null): string | null {
  if (!token) return null
  const dotIdx = token.indexOf(".")
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null
  const payload = token.slice(0, dotIdx)
  const providedSig = token.slice(dotIdx + 1)
  if (!payload || !providedSig) return null

  let requestId: string
  try {
    requestId = Buffer.from(payload, "base64url").toString("utf8")
  } catch {
    return null
  }
  if (!REQUEST_ID_RE.test(requestId)) return null

  let secret: string
  try {
    secret = getOpenSigningSecret()
  } catch {
    return null
  }

  const expectedSig = createHmac("sha256", secret)
    .update(`payment-link-open:${requestId}`)
    .digest("base64url")

  const a = Buffer.from(expectedSig, "utf8")
  const b = Buffer.from(providedSig, "utf8")
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  return requestId
}

export async function getPaymentLinkRequestById(id: string): Promise<PaymentLinkRequestRow | null> {
  const [row] = await db
    .select()
    .from(paymentLinkRequests)
    .where(eq(paymentLinkRequests.id, id))
    .limit(1)
  return row ?? null
}

export async function getPaymentLinkRequestByOrderNumber(
  orderNumber: string,
): Promise<PaymentLinkRequestRow | null> {
  const normalized = orderNumber.trim().toUpperCase()
  if (!normalized) return null
  const [row] = await db
    .select()
    .from(paymentLinkRequests)
    .where(eq(paymentLinkRequests.orderNumber, normalized))
    .limit(1)
  return row ?? null
}

export async function getPaymentLinkRequestByOrderId(orderId: string): Promise<PaymentLinkRequestRow | null> {
  const [row] = await db
    .select()
    .from(paymentLinkRequests)
    .where(eq(paymentLinkRequests.orderId, orderId))
    .limit(1)
  return row ?? null
}

export async function listPaymentLinkRequests(): Promise<
  Array<{ request: PaymentLinkRequestRow; order: OrderWithItems | null }>
> {
  const rows = await db
    .select()
    .from(paymentLinkRequests)
    .orderBy(desc(paymentLinkRequests.createdAt))
    .limit(250)

  const results = await Promise.all(
    rows.map(async (request) => ({
      request,
      order: await getOrderById(request.orderId),
    })),
  )
  return results
}

function appendHistory(
  current: PaymentLinkHistoryEvent[] | null | undefined,
  event: Omit<PaymentLinkHistoryEvent, "at"> & { at?: string },
): PaymentLinkHistoryEvent[] {
  return [...(current ?? []), { ...event, at: event.at ?? new Date().toISOString() }]
}

function discountCentsFromOrder(order: OrderWithItems): number {
  const notes = parseOrderNotes(order.notes)
  const member = Number(notes.member_discount_cents || 0)
  const personal = Number(notes.personal_discount_cents || 0)
  const gap = Math.max(0, order.subtotalCents + order.shippingCents - order.totalCents)
  return Math.max(member + personal, gap)
}

function orderPageUrl(orderNumber: string, locale: Locale): string {
  return `${COMPANY.url}${localizedPath(locale, `/order/${orderNumber}`)}`
}

export async function createPaymentLinkRequest(params: {
  order: OrderWithItems
  locale: Locale
  customerPhone?: string
  customerNote?: string
}): Promise<PaymentLinkRequestRow> {
  const { order, locale, customerPhone, customerNote } = params
  const id = generatePaymentLinkRequestId()
  const now = new Date()

  const initialHistory: PaymentLinkHistoryEvent[] = [
    {
      at: now.toISOString(),
      type: "created",
      summary: `Payment link request created for ${order.orderNumber} (${(order.totalCents / 100).toFixed(2)} ${order.currency})`,
    },
  ]

  const [created] = await db
    .insert(paymentLinkRequests)
    .values({
      id,
      orderId: order.id,
      orderNumber: order.orderNumber,
      lang: locale,
      userId: order.userId ?? null,
      customerName: order.shippingName ?? "",
      customerEmail: order.email,
      customerPhone: customerPhone?.trim() || null,
      method: "payment_link",
      amountCents: order.totalCents,
      currency: order.currency || "EUR",
      status: "pending_details",
      customerNote: customerNote?.trim().slice(0, 400) || null,
      history: initialHistory,
      createdAt: now,
      updatedAt: now,
    })
    .returning()

  // Send localized "order received, payment link coming shortly" email to customer + internal copy.
  const copy = getPaymentLinkCopy(locale)
  const formattedAmount = formatEurLocale(order.totalCents, locale)
  const viewUrl = orderPageUrl(order.orderNumber, locale)

  const customerHtml = renderEmail({
    preheader: copy.orderReceivedHeading,
    headerTitle: copy.orderReceivedHeading,
    variant: "invoice",
    body: [
      emailParagraph(escapeEmailHtml(copy.orderReceivedIntro(order.orderNumber, formattedAmount))),
      emailNotice({ tone: "cobalt", html: escapeEmailHtml(copy.orderReceivedNote) }),
      emailDetails([
        { label: copy.pdfOrderLabel, value: order.orderNumber, mono: true },
        { label: copy.pdfPaymentMethodLabel, value: copy.methodTitle },
        { label: copy.pdfTotalVatLabel, value: formattedAmount },
      ]),
      renderEmailButton(copy.orderViewButton, viewUrl),
      emailParagraph(`${escapeEmailHtml(copy.signatureClosing)}<br><strong>3DEureka</strong>`),
    ].join(""),
  })

  const customerText = [
    copy.orderReceivedHeading,
    "",
    copy.orderReceivedIntro(order.orderNumber, formattedAmount),
    "",
    copy.orderReceivedNote,
    "",
    `${copy.orderViewButton}: ${viewUrl}`,
    "",
    `${copy.signatureClosing} 3DEureka`,
  ].join("\n")

  await Promise.allSettled([
    sendEmail({
      to: order.email,
      subject: copy.orderReceivedSubject(order.orderNumber),
      html: customerHtml,
      text: customerText,
    }),
    sendEmail({
      to: ADMIN_EMAIL,
      subject: `[Payment Link] New request ${order.orderNumber} — €${(order.totalCents / 100).toFixed(2)}`,
      html: `<p>New Payment Link request <strong>${escapeEmailHtml(id)}</strong> for order <strong>${escapeEmailHtml(order.orderNumber)}</strong> (€${(order.totalCents / 100).toFixed(2)}).</p><p>Customer: ${escapeEmailHtml(order.shippingName || "")} (${escapeEmailHtml(order.email)}). Operator will send the Stripe Payment Link via Telegram bot or Admin.</p>`,
      text: `New Payment Link request ${id} for order ${order.orderNumber} (€${(order.totalCents / 100).toFixed(2)}). Customer: ${order.shippingName || ""} (${order.email}).`,
    }),
  ])

  // Post card to Payment Link Telegram bot (non-fatal if Telegram fails).
  try {
    const discountCents = discountCentsFromOrder(order)
    const posted = await postPaymentLinkCard({ request: created, order, discountCents })
    if (posted.anchors.length > 0) {
      const nextHistory = appendHistory(created.history, {
        type: "telegram_posted",
        summary: `Posted request card to ${posted.anchors.length} Telegram chat(s)`,
        telegramAnchors: posted.anchors,
        telegramStage: "awaiting_link",
      })
      await db
        .update(paymentLinkRequests)
        .set({ history: nextHistory, updatedAt: new Date() })
        .where(eq(paymentLinkRequests.id, created.id))
      return { ...created, history: nextHistory }
    } else if (posted.errors.length > 0) {
      console.error("[v0] Payment Link Telegram card failed:", posted.errors.join("; "))
    }
  } catch (err) {
    console.error("[v0] Payment Link Telegram card error:", err)
  }

  return created
}

export async function sendPaymentLink(params: {
  requestId: string
  paymentLinkUrl: string
  paymentInstructions?: string | null
  adminNotes?: string | null
  forceResend?: boolean
  actor?: string
}): Promise<
  | { ok: true; request: PaymentLinkRequestRow; emailSent: boolean; emailError?: string; skippedDuplicate?: boolean }
  | { ok: false; error: string }
> {
  const validated = validatePaymentLinkUrl(params.paymentLinkUrl)
  if (!validated.ok) return { ok: false, error: validated.error }

  const existing = await getPaymentLinkRequestById(params.requestId)
  if (!existing) return { ok: false, error: "Payment link request not found" }
  if (existing.method !== "payment_link") {
    return { ok: false, error: "Request method is not payment_link" }
  }
  if (existing.status === "cancelled") {
    return { ok: false, error: "Cannot send a link for a cancelled request" }
  }

  const order = await getOrderById(existing.orderId)
  if (!order) return { ok: false, error: "Linked order not found" }

  const nextInstructions =
    params.paymentInstructions !== undefined
      ? params.paymentInstructions?.trim() || null
      : existing.paymentInstructions
  const nextAdminNotes =
    params.adminNotes !== undefined ? params.adminNotes?.trim() || null : existing.adminNotes

  // Idempotency: if Telegram operator replies again with the exact same URL and instructions,
  // do not spam duplicate emails unless admin explicitly clicks Resend.
  if (
    !params.forceResend &&
    existing.paymentLinkUrl === validated.url &&
    existing.paymentInstructions === nextInstructions &&
    (existing.status === "details_sent" || existing.status === "awaiting_verification")
  ) {
    return { ok: true, request: existing, emailSent: false, skippedDuplicate: true }
  }

  // Never downgrade paid or awaiting_verification back to details_sent.
  const nextStatus: PaymentLinkStatus =
    existing.status === "paid"
      ? "paid"
      : existing.status === "awaiting_verification"
        ? "awaiting_verification"
        : "details_sent"

  const now = new Date()
  const isResend = existing.detailsSentCount > 0
  const trackingUrl = buildPaymentLinkTrackingUrl(existing.id)

  let nextHistory = appendHistory(existing.history, {
    type: isResend ? "details_resent" : "details_sent",
    summary: `${isResend ? "Payment link resent" : "Payment link saved and sent"}${params.actor ? ` by ${params.actor}` : ""}`,
  })

  const [updated] = await db
    .update(paymentLinkRequests)
    .set({
      paymentLinkUrl: validated.url,
      paymentInstructions: nextInstructions,
      adminNotes: nextAdminNotes,
      status: nextStatus,
      detailsSentAt: now,
      detailsSentCount: existing.detailsSentCount + 1,
      history: nextHistory,
      updatedAt: now,
    })
    .where(eq(paymentLinkRequests.id, existing.id))
    .returning()

  // Generate localized EU PDF proforma invoice with signed tracking URL (never raw Stripe URL).
  const locale: Locale = isLocale(existing.lang) ? existing.lang : "en"
  const copy = getPaymentLinkCopy(locale)
  const formattedAmount = formatEurLocale(existing.amountCents, locale)
  const discountCents = discountCentsFromOrder(order)
  const viewUrl = orderPageUrl(order.orderNumber, locale)

  const pdfBuffer = generatePaymentLinkInvoicePdf({
    order,
    locale,
    trackingUrl,
    paymentInstructions: nextInstructions,
    discountCents,
  })

  const guidanceHtml = `<ul style="margin:8px 0 0;padding-left:18px;color:#374151;font-size:14px;line-height:1.55;">${copy.guidancePoints
    .map((pt) => `<li style="margin:0 0 6px;">${escapeEmailHtml(pt)}</li>`)
    .join("")}</ul>`

  const customerHtml = renderEmail({
    preheader: copy.linkReadyHeading,
    headerTitle: copy.linkReadyHeading,
    variant: "invoice",
    body: [
      emailParagraph(escapeEmailHtml(copy.linkReadyIntro(order.orderNumber, formattedAmount))),
      renderEmailButton(copy.linkReadyPayButton, trackingUrl),
      emailDetails([
        { label: copy.pdfOrderLabel, value: order.orderNumber, mono: true },
        { label: copy.pdfTotalVatLabel, value: formattedAmount },
      ]),
      ...(nextInstructions
        ? [
            emailSectionTitle(copy.instructionsLabel),
            emailNotice({ tone: "cobalt", html: escapeEmailHtml(nextInstructions) }),
          ]
        : []),
      emailSectionTitle(copy.guidanceTitle),
      guidanceHtml,
      emailNotice({ tone: "amber", html: escapeEmailHtml(copy.linkReadyReturnHint) }),
      emailParagraph(
        `${escapeEmailHtml(copy.linkReadyPdfNote)} <a href="${escapeEmailHtml(viewUrl)}" style="color:#111827;text-decoration:underline;">${escapeEmailHtml(copy.orderViewButton)}</a>`,
      ),
      emailParagraph(`${escapeEmailHtml(copy.signatureClosing)}<br><strong>3DEureka</strong>`),
    ].join(""),
  })

  const customerText = [
    copy.linkReadyHeading,
    "",
    copy.linkReadyIntro(order.orderNumber, formattedAmount),
    "",
    `${copy.linkReadyPayButton}: ${trackingUrl}`,
    "",
    ...(nextInstructions ? [`${copy.instructionsLabel}: ${nextInstructions}`, ""] : []),
    copy.guidanceTitle,
    ...copy.guidancePoints.map((pt) => `- ${pt}`),
    "",
    copy.linkReadyReturnHint,
    `${copy.orderViewButton}: ${viewUrl}`,
    "",
    copy.linkReadyPdfNote,
    `${copy.signatureClosing} 3DEureka`,
  ].join("\n")

  const emailRes = await sendEmail({
    to: existing.customerEmail,
    subject: copy.linkReadySubject(order.orderNumber),
    html: customerHtml,
    text: customerText,
    attachments: [
      {
        filename: `3DEureka-Invoice-${order.orderNumber}.pdf`,
        content: pdfBuffer,
        contentType: "application/pdf",
      },
    ],
  })

  // Internal copy to info@3deureka.com
  await sendEmail({
    to: ADMIN_EMAIL,
    subject: `[Payment Link Sent] ${order.orderNumber} — ${formattedAmount}`,
    html: `<p>Payment link sent for <strong>${escapeEmailHtml(order.orderNumber)}</strong> (${escapeEmailHtml(existing.customerEmail)}).</p><p>Tracking link: <a href="${escapeEmailHtml(trackingUrl)}">${escapeEmailHtml(trackingUrl)}</a></p><p>Customer email status: ${emailRes.sent ? "sent" : escapeEmailHtml(emailRes.error || "failed")}</p>`,
    text: `Payment link sent for ${order.orderNumber} (${existing.customerEmail}). Email sent: ${emailRes.sent}.`,
  }).catch(() => undefined)

  // Advance Telegram card stage to link_sent.
  const tgResult = await editPaymentLinkTelegramCards({
    requestId: updated.id,
    history: nextHistory,
    nextStage: "link_sent",
    replyNote: emailRes.sent
      ? "Ссылка сохранена и отправлена покупателю."
      : "Ссылка сохранена в кабинете, но письмо не ушло — проверьте почту.",
  })
  if (tgResult.stageChanged) {
    nextHistory = tgResult.updatedHistory
    await db
      .update(paymentLinkRequests)
      .set({ history: nextHistory, updatedAt: new Date() })
      .where(eq(paymentLinkRequests.id, updated.id))
  }

  return {
    ok: true,
    request: { ...updated, history: nextHistory },
    emailSent: emailRes.sent,
    emailError: emailRes.error,
  }
}

export async function recordPaymentLinkOpened(requestId: string): Promise<string | null> {
  const existing = await getPaymentLinkRequestById(requestId)
  if (!existing || existing.method !== "payment_link" || !existing.paymentLinkUrl) {
    return null
  }

  const alreadyOpened = (existing.history ?? []).some((ev) => ev.type === "link_opened")
  if (!alreadyOpened && existing.status !== "paid" && existing.status !== "cancelled") {
    let nextHistory = appendHistory(existing.history, {
      type: "link_opened",
      summary: "Customer opened the tracked payment link",
    })
    const tgResult = await editPaymentLinkTelegramCards({
      requestId: existing.id,
      history: nextHistory,
      nextStage: "link_opened",
      replyNote: `Заказ ${existing.orderNumber} — покупатель перешёл по ссылке.`,
    })
    if (tgResult.stageChanged) {
      nextHistory = tgResult.updatedHistory
    }
    await db
      .update(paymentLinkRequests)
      .set({ history: nextHistory, updatedAt: new Date() })
      .where(eq(paymentLinkRequests.id, existing.id))
  }

  return existing.paymentLinkUrl
}

export async function reportPaymentLinkPaid(params: {
  orderNumber: string
  customerNote?: string
  sessionUserId?: string | null
  clientIp?: string | null
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const normalized = params.orderNumber.trim().toUpperCase()
  if (!normalized) return { ok: false, error: "Invalid order number" }

  // Basic rate limit: max 1 attempt per 5 seconds per order/IP key.
  const rateKey = `${normalized}:${params.clientIp || "anon"}`
  const lastAt = reportRateLimit.get(rateKey)
  if (lastAt && Date.now() - lastAt < 5000) {
    return { ok: false, error: "Please wait a moment before trying again." }
  }
  reportRateLimit.set(rateKey, Date.now())

  const order = await getOrderByOrderNumber(normalized)
  if (!order) return { ok: false, error: "Order not found" }

  // If the order belongs to a registered account, verify the signed-in user owns it.
  if (order.userId && params.sessionUserId && order.userId !== params.sessionUserId) {
    return { ok: false, error: "Forbidden" }
  }

  const existing = await getPaymentLinkRequestByOrderId(order.id)
  if (!existing || existing.method !== "payment_link") {
    return { ok: false, error: "Payment link request not found" }
  }
  if (existing.status !== "details_sent") {
    return { ok: false, error: "Payment report is not accepted in the current status" }
  }

  const cleanNote = params.customerNote?.trim().slice(0, 400) || null
  const now = new Date()

  let nextHistory = appendHistory(existing.history, {
    type: "customer_reported",
    summary: cleanNote ? `Customer clicked "I have paid": ${cleanNote}` : 'Customer clicked "I have paid"',
  })

  const tgResult = await editPaymentLinkTelegramCards({
    requestId: existing.id,
    history: nextHistory,
    nextStage: "customer_reported",
    replyNote: `Покупатель нажал «Я оплатил» по заказу ${order.orderNumber}. Это НЕ подтверждает оплату — проверьте Stripe и нажмите кнопку.`,
  })
  if (tgResult.stageChanged) {
    nextHistory = tgResult.updatedHistory
  }

  await db
    .update(paymentLinkRequests)
    .set({
      status: "awaiting_verification",
      customerReportedPaidAt: now,
      customerNote: cleanNote ?? existing.customerNote,
      history: nextHistory,
      updatedAt: now,
    })
    .where(eq(paymentLinkRequests.id, existing.id))

  // Order stays pending — NEVER mark order paid here!
  const amountEur = `€${(existing.amountCents / 100).toFixed(2)}`
  await Promise.allSettled([
    sendEmail({
      to: ADMIN_EMAIL,
      subject: `[Verify Payment] Customer reported paid — ${order.orderNumber} (${amountEur})`,
      html: `<p>Customer clicked <strong>I have paid</strong> for order <strong>${escapeEmailHtml(order.orderNumber)}</strong> (${amountEur}).</p><p><strong>This is NOT a Stripe confirmation.</strong> Verify the payment in Stripe manually before confirming in Telegram or Admin.</p>${cleanNote ? `<p>Customer note: ${escapeEmailHtml(cleanNote)}</p>` : ""}`,
      text: `Customer clicked "I have paid" for order ${order.orderNumber} (${amountEur}). This is NOT a Stripe confirmation. Verify manually in Stripe before confirming.${cleanNote ? `\nNote: ${cleanNote}` : ""}`,
    }),
    sendTelegramNotification(
      `Покупатель нажал «Я оплатил» (Payment Link)\nЗаказ: ${order.orderNumber}\nСумма: ${amountEur}\nEmail: ${order.email}\nВНИМАНИЕ: заказ НЕ оплачен, проверьте Stripe и подтвердите в боте заявок или админке.`,
    ),
  ])

  return { ok: true }
}

export async function updatePaymentLinkStatus(params: {
  requestId: string
  status: PaymentLinkStatus
  syncOrderStatus: boolean
  adminNotes?: string | null
  actor?: string
}): Promise<
  | { ok: true; request: PaymentLinkRequestRow; alreadyPaid?: boolean }
  | { ok: false; error: string }
> {
  const existing = await getPaymentLinkRequestById(params.requestId)
  if (!existing) return { ok: false, error: "Payment link request not found" }
  if (existing.method !== "payment_link") {
    return { ok: false, error: "Request method is not payment_link" }
  }

  if (existing.status === "paid" && params.status === "paid") {
    return { ok: true, request: existing, alreadyPaid: true }
  }

  const now = new Date()
  let nextHistory = existing.history ?? []
  const statusChanged = existing.status !== params.status
  if (statusChanged) {
    nextHistory = appendHistory(nextHistory, {
      type: "status_changed",
      summary: `Status changed: ${existing.status} -> ${params.status}${params.actor ? ` by ${params.actor}` : ""}`,
    })
  }

  const nextAdminNotes =
    params.adminNotes !== undefined ? params.adminNotes?.trim() || null : existing.adminNotes

  // Set paidAt once — never overwrite an existing paidAt.
  const nextPaidAt = params.status === "paid" ? existing.paidAt ?? now : existing.paidAt

  if (params.status === "paid" || params.status === "cancelled") {
    const tgResult = await editPaymentLinkTelegramCards({
      requestId: existing.id,
      history: nextHistory,
      nextStage: params.status,
      replyNote:
        params.status === "paid"
          ? `Оплата по заказу ${existing.orderNumber} подтверждена${params.actor ? ` (${params.actor})` : ""}.`
          : `Заявка по заказу ${existing.orderNumber} отменена.`,
    })
    if (tgResult.stageChanged) {
      nextHistory = tgResult.updatedHistory
    }
  }

  const [updated] = await db
    .update(paymentLinkRequests)
    .set({
      status: params.status,
      paidAt: nextPaidAt,
      adminNotes: nextAdminNotes,
      history: nextHistory,
      updatedAt: now,
    })
    .where(eq(paymentLinkRequests.id, existing.id))
    .returning()

  // Sync order status ONLY when explicitly requested.
  if (params.syncOrderStatus) {
    if (params.status === "paid") {
      await updateOrderStatus(existing.orderId, "paid")
    } else if (params.status === "cancelled") {
      await updateOrderStatus(existing.orderId, "cancelled")
    }
  }

  return { ok: true, request: updated }
}

export async function savePaymentLinkAdminNotes(
  requestId: string,
  adminNotes: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const existing = await getPaymentLinkRequestById(requestId)
  if (!existing) return { ok: false, error: "Payment link request not found" }
  await db
    .update(paymentLinkRequests)
    .set({ adminNotes: adminNotes.trim() || null, updatedAt: new Date() })
    .where(eq(paymentLinkRequests.id, requestId))
  return { ok: true }
}
