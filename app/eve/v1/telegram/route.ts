import { createConnectWebhookVerifier } from '@vercel/connect/chat'
import { getToken } from '@vercel/connect'
import { Api } from 'grammy'
import { ownerMessage, reply } from '@/lib/ai/owner'
import { models } from '@/lib/ai/cases'

export const maxDuration = 60
const verify = createConnectWebhookVerifier()
const connector = 'telegram/3deureka-ai-owner'

export async function POST(request: Request) {
  const raw = await request.text()
  try {
    if (!await verify(request, raw)) return new Response(null, { status: 401 })
  } catch {
    return new Response(null, { status: 401 })
  }
  const owner = process.env.TELEGRAM_CHAT_ID
  if (!owner || !/^[1-9]\d+$/.test(owner)) return new Response(null, { status: 503 })
  const message = ownerMessage(raw, owner)
  if (!message) return new Response(null, { status: 204 })
  try {
    const api = new Api(await getToken(connector, { subject: { type: 'app' } }), { timeoutSeconds: 10 })
    const answer = await reply(message, models.Flash).catch(() => 'Abliteration не ответил. Попробуйте ещё раз позже.')
    await api.sendMessage(owner, Array.from(answer).slice(0, 3900).join(''), {
      link_preview_options: { is_disabled: true },
      protect_content: true,
    })
  } catch {
    console.error('Owner Telegram delivery failed')
    return new Response(null, { status: 502 })
  }
  return new Response(null, { status: 204 })
}
