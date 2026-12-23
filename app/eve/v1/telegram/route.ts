import { createConnectWebhookVerifier } from "@vercel/connect/chat"
import { getToken } from "@vercel/connect"
import { Api, InlineKeyboard } from "grammy"
import { ownerUpdate } from "@/lib/ai/owner"
import { handleUpdate } from "@/lib/ai/approval"

export const maxDuration = 60
const verify = createConnectWebhookVerifier()
const connector = "telegram/3deureka-ai-owner"
export async function POST(request: Request) {
  const raw = await request.text()
  try {
    if (!(await verify(request, raw))) return new Response(null, { status: 401 })
  } catch {
    return new Response(null, { status: 401 })
  }
  const owner = process.env.TELEGRAM_CHAT_ID
  if (!owner || !/^\d+$/.test(owner)) return new Response(null, { status: 503 })
  const u = ownerUpdate(raw, owner)
  if (!u || process.env.VERCEL_ENV !== "production") return new Response(null, { status: 204 })
  try {
    const api = new Api(await getToken(connector, { subject: { type: "app" } }), { timeoutSeconds: 10 })
    if ("callback_query" in u) await api.answerCallbackQuery(u.callback_query.id).catch(() => undefined)
    await handleUpdate(owner, u, async (text, key) => {
      const keyboard = key
        ? new InlineKeyboard().text("Подтвердить", `yes:${key}`).text("Отменить", `no:${key}`)
        : undefined
      const chars = Array.from(text)
      let messageId = 0
      for (let pos = 0; pos < chars.length && pos < 15600; pos += 3900) {
        const chunk =
          chars.slice(pos, pos + 3900).join("") +
          (pos === 11700 && chars.length > 15600 ? "\nПродолжение — в админке." : "")
        const result = await api.sendMessage(owner, chunk, {
          link_preview_options: { is_disabled: true },
          protect_content: true,
          reply_markup: keyboard,
        })
        messageId = result.message_id
      }
      return messageId
    })
    return new Response(null, { status: 204 })
  } catch {
    console.error("Owner Telegram delivery failed")
    return new Response(null, { status: 502 })
  }
}
