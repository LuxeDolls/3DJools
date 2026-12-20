import { NextResponse } from "next/server"
import {
  getPaymentLinkRequestById,
  getPaymentLinkRequestByOrderNumber,
  sendPaymentLink,
  updatePaymentLinkStatus,
  validatePaymentLinkUrl,
} from "@/lib/payments/payment-link"
import {
  answerBotCallback,
  extractHttpsUrls,
  extractRequestLookup,
  getPaymentBotConfig,
  sendBotReply,
  verifyWebhookSecret,
} from "@/lib/payments/payment-link-telegram"

export const dynamic = "force-dynamic"

type TelegramUser = {
  id: number
  is_bot?: boolean
  username?: string
  first_name?: string
}

type TelegramChat = {
  id: number
  type: "private" | "group" | "supergroup" | "channel"
}

type TelegramMessage = {
  message_id: number
  from?: TelegramUser
  chat: TelegramChat
  text?: string
  caption?: string
  reply_to_message?: {
    text?: string
    caption?: string
  }
}

type TelegramCallbackQuery = {
  id: string
  from: TelegramUser
  data?: string
  message?: TelegramMessage
}

type TelegramUpdate = {
  update_id?: number
  message?: TelegramMessage
  callback_query?: TelegramCallbackQuery
}

const PLPAY_CALLBACK_RE = /^plpay:(mtr_[a-z0-9]+)$/

export async function POST(request: Request) {
  const secretHeader = request.headers.get("x-telegram-bot-api-secret-token")
  if (!verifyWebhookSecret(secretHeader)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  let update: TelegramUpdate
  try {
    update = (await request.json()) as TelegramUpdate
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
  }

  if (typeof update?.update_id !== "number") {
    return NextResponse.json({ error: "Missing update_id" }, { status: 400 })
  }

  try {
    const cfg = getPaymentBotConfig()

    // 1. Inline button callback: plpay:<id>
    if (update.callback_query) {
      const cq = update.callback_query
      const data = cq.data ?? ""
      const match = PLPAY_CALLBACK_RE.exec(data)
      if (!match) {
        await answerBotCallback(cq.id, "Неизвестное действие", false)
        return NextResponse.json({ ok: true })
      }

      const senderId = String(cq.from.id)
      if (cfg.operatorIds.length === 0 || !cfg.operatorIds.includes(senderId)) {
        await answerBotCallback(cq.id, "Нет доступа: ваш user_id не в списке операторов.", true)
        return NextResponse.json({ ok: true })
      }

      const requestId = match[1]!
      const existing = await getPaymentLinkRequestById(requestId)
      if (!existing || existing.method !== "payment_link") {
        await answerBotCallback(cq.id, "Заявка не найдена.", true)
        return NextResponse.json({ ok: true })
      }

      if (existing.status === "paid") {
        await answerBotCallback(cq.id, "Уже подтверждено.", false)
        return NextResponse.json({ ok: true })
      }

      const actor = cq.from.username ? `@${cq.from.username}` : `operator:${senderId}`
      const res = await updatePaymentLinkStatus({
        requestId,
        status: "paid",
        syncOrderStatus: true,
        actor,
      })

      if (!res.ok) {
        await answerBotCallback(cq.id, `Ошибка: ${res.error}`, true)
      } else if (res.alreadyPaid) {
        await answerBotCallback(cq.id, "Уже подтверждено.", false)
      } else {
        await answerBotCallback(cq.id, `Оплата по ${existing.orderNumber} подтверждена!`, false)
      }
      return NextResponse.json({ ok: true })
    }

    // 2. Incoming text / caption message
    const msg = update.message
    if (!msg || msg.from?.is_bot) {
      return NextResponse.json({ ok: true })
    }

    const chatIdStr = String(msg.chat.id)
    const userIdStr = msg.from ? String(msg.from.id) : ""
    const isPrivate = msg.chat.type === "private"
    const isAllowedChat = cfg.chatIds.includes(chatIdStr)
    const isOperator = cfg.operatorIds.length > 0 && cfg.operatorIds.includes(userIdStr)
    const text = (msg.text ?? msg.caption ?? "").trim()

    // Commands: /start, /help, /id in allowed chats or any private DM
    if (/^\/(start|help|id)(@\S+)?\b/i.test(text)) {
      if (isPrivate || isAllowedChat) {
        const roleNote = isOperator
          ? "Ваш user_id в списке разрешённых операторов."
          : "Ваш user_id пока НЕ добавлен в TELEGRAM_PAYMENT_OPERATOR_IDS."
        await sendBotReply(
          msg.chat.id,
          `3DEureka Payment Link Bot\n\nВаш user_id: ${userIdStr}\nchat_id: ${chatIdStr}\n${roleNote}\n\nКак работать:\n1. Ответьте на карточку заявки одной HTTPS-ссылкой оплаты.\n2. Сразу после отправки ссылки на карточке появится кнопка «Подтвердить оплату» — можно подтверждать оплату, даже если покупатель забыл нажать «Я оплатил».\n3. Для старых карточек можно также ответить командой /paid или написать /paid 3DE-...`,
          msg.message_id,
        )
      }
      return NextResponse.json({ ok: true })
    }

    // Only accept messages from allowed group chats or private DMs of allowed operators
    if (!isAllowedChat && !(isPrivate && isOperator)) {
      return NextResponse.json({ ok: true })
    }

    // Check if the message is a reply to a request card or contains a URL / plreq / order number
    const replyText = msg.reply_to_message?.text ?? msg.reply_to_message?.caption ?? ""
    const lookup = extractRequestLookup({ replyText, messageText: text })

    // Command: /paid (reply to a card or `/paid 3DE-...` / `/paid plreq:...`)
    if (/^\/paid(@\S+)?(\s|$)/i.test(text)) {
      if (!isOperator) {
        await sendBotReply(
          msg.chat.id,
          cfg.operatorIds.length === 0
            ? "Список операторов (TELEGRAM_PAYMENT_OPERATOR_IDS) пуст — подтверждение оплаты недоступно."
            : "Нет доступа: только разрешённые операторы могут подтверждать оплату.",
          msg.message_id,
        )
        return NextResponse.json({ ok: true })
      }

      if (!lookup.requestId && !lookup.orderNumber) {
        await sendBotReply(
          msg.chat.id,
          "Укажите заказ: ответьте командой /paid на карточку заявки или напишите /paid 3DE-...",
          msg.message_id,
        )
        return NextResponse.json({ ok: true })
      }

      const targetRequest = lookup.requestId
        ? await getPaymentLinkRequestById(lookup.requestId)
        : await getPaymentLinkRequestByOrderNumber(lookup.orderNumber!)

      if (!targetRequest || targetRequest.method !== "payment_link") {
        await sendBotReply(
          msg.chat.id,
          `Заявка не найдена (${lookup.requestId || lookup.orderNumber}).`,
          msg.message_id,
        )
        return NextResponse.json({ ok: true })
      }

      if (targetRequest.status === "paid") {
        await sendBotReply(
          msg.chat.id,
          `Оплата по заказу ${targetRequest.orderNumber} уже подтверждена.`,
          msg.message_id,
        )
        return NextResponse.json({ ok: true })
      }

      const actor = msg.from?.username ? `@${msg.from.username}` : `operator:${userIdStr}`
      const res = await updatePaymentLinkStatus({
        requestId: targetRequest.id,
        status: "paid",
        syncOrderStatus: true,
        actor,
      })

      if (!res.ok) {
        await sendBotReply(msg.chat.id, `Ошибка подтверждения: ${res.error}`, msg.message_id)
      } else if (res.alreadyPaid) {
        await sendBotReply(
          msg.chat.id,
          `Оплата по заказу ${targetRequest.orderNumber} уже подтверждена.`,
          msg.message_id,
        )
      } else {
        await sendBotReply(
          msg.chat.id,
          `Оплата по заказу ${targetRequest.orderNumber} подтверждена (${actor}). Заказ переведён в paid.`,
          msg.message_id,
        )
      }
      return NextResponse.json({ ok: true })
    }

    const rawUrls = extractHttpsUrls(text)

    // Ignore unrelated chatter in group chats unless it references a request or contains a URL
    if (!lookup.requestId && !lookup.orderNumber && rawUrls.length === 0) {
      return NextResponse.json({ ok: true })
    }

    // Strict operator allowlist check (even inside allowed groups!)
    if (!isOperator) {
      await sendBotReply(
        msg.chat.id,
        cfg.operatorIds.length === 0
          ? "Список операторов (TELEGRAM_PAYMENT_OPERATOR_IDS) пуст — ссылки пока не принимаются."
          : "Нет доступа: только разрешённые операторы могут присылать платёжные ссылки.",
        msg.message_id,
      )
      return NextResponse.json({ ok: true })
    }

    // Validate URLs: must be strictly ONE valid HTTPS URL
    const validUrls: string[] = []
    for (const candidate of rawUrls) {
      const check = validatePaymentLinkUrl(candidate)
      if (check.ok) validUrls.push(check.url)
    }

    if (validUrls.length === 0) {
      await sendBotReply(
        msg.chat.id,
        "Не найдена корректная HTTPS-ссылка. Ответьте на карточку заявки ровно одной ссылкой вида https://buy.stripe.com/...",
        msg.message_id,
      )
      return NextResponse.json({ ok: true })
    }
    if (validUrls.length > 1) {
      await sendBotReply(
        msg.chat.id,
        `Найдено несколько ссылок (${validUrls.length}). Пришлите ровно одну HTTPS-ссылку на оплату.`,
        msg.message_id,
      )
      return NextResponse.json({ ok: true })
    }

    if (!lookup.requestId && !lookup.orderNumber) {
      await sendBotReply(
        msg.chat.id,
        "Не удалось определить заявку. Ответьте (Reply) на карточку заявки или укажите plreq:... / номер заказа 3DE-...",
        msg.message_id,
      )
      return NextResponse.json({ ok: true })
    }

    const targetRequest = lookup.requestId
      ? await getPaymentLinkRequestById(lookup.requestId)
      : await getPaymentLinkRequestByOrderNumber(lookup.orderNumber!)

    if (!targetRequest) {
      await sendBotReply(
        msg.chat.id,
        `Заявка не найдена (${lookup.requestId || lookup.orderNumber}).`,
        msg.message_id,
      )
      return NextResponse.json({ ok: true })
    }

    if (targetRequest.method !== "payment_link") {
      await sendBotReply(
        msg.chat.id,
        "Эта заявка использует другой способ оплаты, ссылку прикрепить нельзя.",
        msg.message_id,
      )
      return NextResponse.json({ ok: true })
    }

    const actor = msg.from?.username ? `@${msg.from.username}` : `operator:${userIdStr}`
    const sendRes = await sendPaymentLink({
      requestId: targetRequest.id,
      paymentLinkUrl: validUrls[0]!,
      actor,
    })

    if (!sendRes.ok) {
      await sendBotReply(msg.chat.id, `Ошибка сохранения ссылки: ${sendRes.error}`, msg.message_id)
      return NextResponse.json({ ok: true })
    }

    if (sendRes.skippedDuplicate) {
      await sendBotReply(
        msg.chat.id,
        `Эта же ссылка уже отправлена по заказу ${targetRequest.orderNumber}. Повторное письмо не отправлялось.`,
        msg.message_id,
      )
      return NextResponse.json({ ok: true })
    }

    if (!sendRes.emailSent) {
      await sendBotReply(
        msg.chat.id,
        `Ссылка сохранена в кабинете для заказа ${targetRequest.orderNumber}, но письмо покупателю не ушло (${sendRes.emailError || "проверьте SMTP"}).`,
        msg.message_id,
      )
    } else {
      await sendBotReply(
        msg.chat.id,
        `Готово! Ссылка для ${targetRequest.orderNumber} сохранена и отправлена покупателю (письмо + PDF + страница заказа).`,
        msg.message_id,
      )
    }
  } catch (err) {
    // Log and still return 200 so Telegram doesn't infinitely retry a broken update.
    console.error("[v0] Payment Link Telegram webhook error:", err)
  }

  return NextResponse.json({ ok: true })
}
