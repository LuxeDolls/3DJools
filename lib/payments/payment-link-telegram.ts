import "server-only"

import { createHmac, timingSafeEqual } from "node:crypto"
import { COMPANY } from "@/lib/company"
import type {
  PaymentLinkHistoryEvent,
  PaymentLinkRequestRow,
  PaymentLinkTelegramAnchor,
  PaymentLinkTelegramStage,
} from "@/lib/db/schema"
import type { OrderWithItems } from "@/lib/orders/queries"

const STAGE_RANK: Record<PaymentLinkTelegramStage, number> = {
  awaiting_link: 0,
  link_sent: 1,
  link_opened: 2,
  customer_reported: 3,
  paid: 4,
  cancelled: 5,
}

const REQUEST_ID_RE = /^mtr_[a-z0-9]+$/
const PLREQ_RE = /\bplreq:(mtr_[a-z0-9]+)\b/i
const ORDER_NUM_RE = /\b(3DE-\d{8}-[A-Z0-9]{4,8})\b/i

export function parseCsvIdList(raw: string | undefined): string[] {
  if (!raw) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const part of raw.split(",")) {
    const trimmed = part.trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    result.push(trimmed)
  }
  return result
}

export function getPaymentBotConfig() {
  const token = process.env.TELEGRAM_PAYMENT_BOT_TOKEN?.trim() || ""
  const chatIds = parseCsvIdList(process.env.TELEGRAM_PAYMENT_CHAT_ID)
  const operatorIds = parseCsvIdList(process.env.TELEGRAM_PAYMENT_OPERATOR_IDS)

  let webhookSecret = process.env.TELEGRAM_PAYMENT_WEBHOOK_SECRET?.trim() || ""
  if (!webhookSecret) {
    const authSecret = process.env.BETTER_AUTH_SECRET?.trim()
    if (authSecret) {
      webhookSecret = createHmac("sha256", authSecret)
        .update("telegram-payment-link-webhook")
        .digest("hex")
    }
  }

  return {
    token,
    chatIds,
    operatorIds,
    webhookSecret,
    webhookUrl: `${COMPANY.url}/api/telegram/payment-link/webhook`,
  }
}

export function verifyWebhookSecret(headerValue: string | null): boolean {
  const { webhookSecret } = getPaymentBotConfig()
  if (!webhookSecret || !headerValue) return false
  const expected = Buffer.from(webhookSecret, "utf8")
  const provided = Buffer.from(headerValue, "utf8")
  if (expected.length !== provided.length) return false
  return timingSafeEqual(expected, provided)
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

function formatEur(cents: number): string {
  return `€${(cents / 100).toFixed(2)}`
}

function stageHeader(stage: PaymentLinkTelegramStage): { title: string; hint: string } {
  switch (stage) {
    case "awaiting_link":
      return {
        title: "Ожидает ссылку",
        hint: "Создайте Stripe Payment Link на точную сумму в EUR и ответьте на это сообщение одной HTTPS-ссылкой.",
      }
    case "link_sent":
      return {
        title: "Ссылка отправлена покупателю",
        hint: "Покупателю отправлено письмо с PDF и трекинг-ссылкой. Если оплата уже пришла, а покупатель забыл нажать «Я оплатил», можно подтвердить оплату кнопкой ниже.",
      }
    case "link_opened":
      return {
        title: "Покупатель открыл ссылку",
        hint: "Ссылка открыта. Если оплата уже пришла в Stripe/платёжке, а покупатель не нажал «Я оплатил», можно подтвердить оплату кнопкой ниже.",
      }
    case "customer_reported":
      return {
        title: "Покупатель нажал «Я оплатил»",
        hint: "ВНИМАНИЕ: это НЕ подтверждение оплаты! Проверьте платёж в Stripe (succeeded, точная сумма EUR, этот заказ) и только потом нажмите кнопку ниже.",
      }
    case "paid":
      return {
        title: "Оплата подтверждена",
        hint: "Оплату подтвердили, заказ переведён в paid и готов к отгрузке.",
      }
    case "cancelled":
      return {
        title: "Заявка отменена",
        hint: "Заявка отменена. Возврат в Stripe (если был платёж) выполняется отдельно вручную.",
      }
  }
}

export function buildCardBody(params: {
  request: PaymentLinkRequestRow
  order: OrderWithItems
  discountCents?: number
  operatorListEmpty: boolean
}): string {
  const { request, order, discountCents = 0, operatorListEmpty } = params
  const addressParts = [
    order.shippingAddress1,
    order.shippingAddress2,
    [order.shippingPostalCode, order.shippingCity].filter(Boolean).join(" "),
    order.shippingCountry,
  ].filter(Boolean)

  const itemLines = order.items.map((item) => {
    const label = [item.brandName, item.productName].filter(Boolean).join(" — ")
    return `• ${item.quantity} × ${escapeHtml(label)} — ${formatEur(item.lineTotalCents)}`
  })

  const lines: string[] = [
    `<b>Нужен Payment Link · ${escapeHtml(order.orderNumber)}</b>`,
    `<code>plreq:${escapeHtml(request.id)}</code>`,
    `Магазин: 3DEureka (EU) · Язык: <b>${escapeHtml(request.lang.toUpperCase())}</b>`,
    "",
    `Покупатель: ${escapeHtml(request.customerName || "—")}`,
    `Email: ${escapeHtml(request.customerEmail)}`,
    ...(request.customerPhone ? [`Телефон: ${escapeHtml(request.customerPhone)}`] : []),
    `Адрес: ${escapeHtml(addressParts.join(", ") || "—")}`,
    "",
    "<b>Состав заказа:</b>",
    ...itemLines,
    "",
    `Подытог: ${formatEur(order.subtotalCents)}`,
    ...(discountCents > 0 ? [`Скидка: -${formatEur(discountCents)}`] : []),
    `Доставка: ${order.shippingCents === 0 ? "Бесплатно" : formatEur(order.shippingCents)}`,
    `<b>К оплате: ${formatEur(request.amountCents)} ${escapeHtml(request.currency)}</b>`,
    ...(request.customerNote ? ["", `Комментарий покупателя: ${escapeHtml(request.customerNote)}`] : []),
    "",
    "Инструкция: создайте одноразовый Payment Link в Stripe на точную сумму выше (EUR) и ответьте на это сообщение одной HTTPS-ссылкой.",
    "Ссылка уйдёт покупателю на почту (с PDF-инвойсом) и на страницу заказа через трекинг-редирект.",
    "После оплаты покупатель нажмёт «Я оплатил» — это только заявка на проверку, не подтверждение.",
  ]

  if (operatorListEmpty) {
    lines.push(
      "",
      "⚠️ <b>TELEGRAM_PAYMENT_OPERATOR_IDS пуст</b> — сейчас никто не сможет прислать ссылку или подтвердить оплату через бота.",
    )
  }

  return lines.join("\n")
}

function renderCardText(stage: PaymentLinkTelegramStage, body: string, requestId: string): string {
  const { title, hint } = stageHeader(stage)
  const suffix = body.includes(`plreq:${requestId}`) ? "" : `\n<code>plreq:${escapeHtml(requestId)}</code>`
  return `<b>[${escapeHtml(title)}]</b>\n<i>${escapeHtml(hint)}</i>\n\n${body}${suffix}`.slice(0, 4090)
}

async function telegramApi<T = unknown>(
  token: string,
  method: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; result?: T; description?: string; errorCode?: number }> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean
      result?: T
      description?: string
      error_code?: number
    }
    return {
      ok: Boolean(data.ok),
      result: data.result,
      description: data.description,
      errorCode: data.error_code ?? res.status,
    }
  } catch (err) {
    return {
      ok: false,
      description: err instanceof Error ? err.message : "Network error",
    }
  }
}

export function humanizeTelegramError(description?: string): string {
  const d = (description || "").toLowerCase()
  if (d.includes("bot can't initiate conversation") || d.includes("forbidden: bot was blocked")) {
    return "Бот не может написать первым: получатель должен открыть бота в Telegram и нажать /start."
  }
  if (d.includes("chat not found") || d.includes("bot is not a member") || d.includes("kicked")) {
    return "Чат не найден или бот не добавлен в эту группу. Добавьте бота в группу и убедитесь в правильности chat_id."
  }
  return description || "Неизвестная ошибка Telegram API"
}

export function collectRecipientChatIds(): string[] {
  const { chatIds, operatorIds } = getPaymentBotConfig()
  const merged = new Set<string>([...chatIds, ...operatorIds])
  return Array.from(merged)
}

export async function postPaymentLinkCard(params: {
  request: PaymentLinkRequestRow
  order: OrderWithItems
  discountCents?: number
}): Promise<{ anchors: PaymentLinkTelegramAnchor[]; errors: string[] }> {
  const cfg = getPaymentBotConfig()
  if (!cfg.token) {
    return { anchors: [], errors: ["TELEGRAM_PAYMENT_BOT_TOKEN is not configured"] }
  }
  const recipients = collectRecipientChatIds()
  if (recipients.length === 0) {
    return { anchors: [], errors: ["No recipients configured (TELEGRAM_PAYMENT_CHAT_ID / TELEGRAM_PAYMENT_OPERATOR_IDS)"] }
  }

  const body = buildCardBody({
    request: params.request,
    order: params.order,
    discountCents: params.discountCents,
    operatorListEmpty: cfg.operatorIds.length === 0,
  })
  const text = renderCardText("awaiting_link", body, params.request.id)

  const anchors: PaymentLinkTelegramAnchor[] = []
  const errors: string[] = []

  for (const chatId of recipients) {
    const res = await telegramApi<{ message_id: number }>(cfg.token, "sendMessage", {
      chat_id: chatId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    })
    if (res.ok && res.result?.message_id) {
      anchors.push({ chatId, messageId: res.result.message_id, body })
    } else {
      errors.push(`chat ${chatId}: ${humanizeTelegramError(res.description)}`)
    }
  }

  return { anchors, errors }
}

export function canAdvanceStage(
  current: PaymentLinkTelegramStage | undefined,
  next: PaymentLinkTelegramStage,
): boolean {
  if (!current) return true
  if (current === "paid") return false
  if (next === "cancelled") return true
  if (current === "cancelled") return false
  return STAGE_RANK[next] > STAGE_RANK[current]
}

export async function editPaymentLinkTelegramCards(params: {
  requestId: string
  history: PaymentLinkHistoryEvent[]
  nextStage: PaymentLinkTelegramStage
  replyNote?: string
}): Promise<{ updatedHistory: PaymentLinkHistoryEvent[]; stageChanged: boolean }> {
  const { requestId, history, nextStage, replyNote } = params
  const postedIndex = history.findIndex(
    (ev) => ev.type === "telegram_posted" && Array.isArray(ev.telegramAnchors) && ev.telegramAnchors.length > 0,
  )
  if (postedIndex === -1) {
    return { updatedHistory: history, stageChanged: false }
  }

  const posted = history[postedIndex]!
  const currentStage = posted.telegramStage ?? "awaiting_link"
  if (!canAdvanceStage(currentStage, nextStage)) {
    return { updatedHistory: history, stageChanged: false }
  }

  const cfg = getPaymentBotConfig()
  const anchors = posted.telegramAnchors ?? []

  if (cfg.token && anchors.length > 0) {
    const showConfirmButton =
      nextStage === "link_sent" ||
      nextStage === "link_opened" ||
      nextStage === "customer_reported"

    const replyMarkup = showConfirmButton
      ? {
          inline_keyboard: [
            [{ text: "Подтвердить оплату", callback_data: `plpay:${requestId}` }],
          ],
        }
      : { inline_keyboard: [] }

    const shouldReply =
      nextStage === "link_sent" ||
      nextStage === "link_opened" ||
      nextStage === "customer_reported" ||
      nextStage === "paid"

    for (const anchor of anchors) {
      const text = renderCardText(nextStage, anchor.body, requestId)
      const editRes = await telegramApi(cfg.token, "editMessageText", {
        chat_id: anchor.chatId,
        message_id: anchor.messageId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: replyMarkup,
      })
      if (!editRes.ok && !(editRes.description || "").toLowerCase().includes("message is not modified")) {
        console.error("[v0] Payment Link Telegram editMessageText failed:", anchor.chatId, editRes.description)
      }

      if (shouldReply) {
        const { title } = stageHeader(nextStage)
        const statusLine = replyNote ? `${title}: ${replyNote}` : title
        await telegramApi(cfg.token, "sendMessage", {
          chat_id: anchor.chatId,
          reply_to_message_id: anchor.messageId,
          text: statusLine,
          disable_web_page_preview: true,
        })
      }
    }
  }

  const updatedHistory = history.map((ev, idx) =>
    idx === postedIndex ? { ...ev, telegramStage: nextStage } : ev,
  )
  return { updatedHistory, stageChanged: true }
}

export async function sendBotReply(chatId: string | number, text: string, replyToMessageId?: number) {
  const { token } = getPaymentBotConfig()
  if (!token) return
  await telegramApi(token, "sendMessage", {
    chat_id: chatId,
    text,
    ...(replyToMessageId ? { reply_to_message_id: replyToMessageId } : {}),
    disable_web_page_preview: true,
  })
}

export async function answerBotCallback(callbackQueryId: string, text: string, showAlert = false) {
  const { token } = getPaymentBotConfig()
  if (!token) return
  await telegramApi(token, "answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    text: text.slice(0, 190),
    show_alert: showAlert,
  })
}

export function extractHttpsUrls(text: string): string[] {
  const matches = text.match(/https:\/\/[^\s<>"{}|\\^`[\]]+/gi) ?? []
  return matches.map((raw) => raw.replace(/[),.;]+$/g, ""))
}

export function extractRequestLookup(params: {
  replyText?: string
  messageText: string
}): { requestId?: string; orderNumber?: string } {
  const replyPlreq = params.replyText?.match(PLREQ_RE)?.[1]
  if (replyPlreq && REQUEST_ID_RE.test(replyPlreq)) return { requestId: replyPlreq }

  const msgPlreq = params.messageText.match(PLREQ_RE)?.[1]
  if (msgPlreq && REQUEST_ID_RE.test(msgPlreq)) return { requestId: msgPlreq }

  const replyOrder = params.replyText?.match(ORDER_NUM_RE)?.[1]
  if (replyOrder) return { orderNumber: replyOrder.toUpperCase() }

  const msgOrder = params.messageText.match(ORDER_NUM_RE)?.[1]
  if (msgOrder) return { orderNumber: msgOrder.toUpperCase() }

  return {}
}

export async function testPaymentLinkBot(): Promise<{
  ok: boolean
  webhookRegistered: boolean
  webhookError?: string
  configWarnings: string[]
  deliveries: Array<{ chatId: string; ok: boolean; error?: string }>
}> {
  const cfg = getPaymentBotConfig()
  const configWarnings: string[] = []
  if (!cfg.token) configWarnings.push("TELEGRAM_PAYMENT_BOT_TOKEN не задан.")
  if (cfg.chatIds.length === 0) configWarnings.push("TELEGRAM_PAYMENT_CHAT_ID не задан.")
  if (cfg.operatorIds.length === 0) {
    configWarnings.push("TELEGRAM_PAYMENT_OPERATOR_IDS пуст — никто не сможет прислать ссылку или подтвердить оплату.")
  }
  if (!cfg.webhookSecret) {
    configWarnings.push("TELEGRAM_PAYMENT_WEBHOOK_SECRET не задан (и нет BETTER_AUTH_SECRET для fallback).")
  }

  if (!cfg.token) {
    return { ok: false, webhookRegistered: false, configWarnings, deliveries: [] }
  }

  const webhookRes = await telegramApi(cfg.token, "setWebhook", {
    url: cfg.webhookUrl,
    secret_token: cfg.webhookSecret || undefined,
    allowed_updates: ["message", "callback_query"],
  })

  const recipients = collectRecipientChatIds()
  const deliveries: Array<{ chatId: string; ok: boolean; error?: string }> = []

  for (const chatId of recipients) {
    const res = await telegramApi(cfg.token, "sendMessage", {
      chat_id: chatId,
      text: `Тест бота Payment Link (3DEureka).\nWebhook: ${webhookRes.ok ? "зарегистрирован" : "ошибка"}\nОператоров в allowlist: ${cfg.operatorIds.length}`,
      disable_web_page_preview: true,
    })
    deliveries.push({
      chatId,
      ok: res.ok,
      error: res.ok ? undefined : humanizeTelegramError(res.description),
    })
  }

  const allSent = deliveries.length > 0 && deliveries.every((d) => d.ok)
  return {
    ok: webhookRes.ok && allSent && configWarnings.length === 0,
    webhookRegistered: webhookRes.ok,
    webhookError: webhookRes.ok ? undefined : webhookRes.description,
    configWarnings,
    deliveries,
  }
}
