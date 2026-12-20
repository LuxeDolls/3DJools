import { handleWhopWebhook, verifyWhopWebhookSignature } from "@/lib/payments/whop"

export const dynamic = "force-dynamic"
export const maxDuration = 60
export const preferredRegion = ["fra1"]

const HANDLED_EVENTS = new Set(["payment.succeeded", "payment.failed", "payment.canceled"])

export async function POST(request: Request) {
  const secret = process.env.WHOP_WEBHOOK_SECRET?.trim()
  if (!secret) {
    console.error("[v0] Whop webhook rejected: WHOP_WEBHOOK_SECRET is not configured")
    return Response.json({ error: "Webhook not configured" }, { status: 503 })
  }

  const rawBody = await request.text()
  const valid = verifyWhopWebhookSignature(
    rawBody,
    {
      webhookId: request.headers.get("webhook-id") ?? "",
      webhookTimestamp: request.headers.get("webhook-timestamp") ?? "",
      webhookSignature: request.headers.get("webhook-signature") ?? "",
    },
    secret,
  )
  if (!valid) {
    return Response.json({ error: "Invalid signature" }, { status: 401 })
  }

  let event: { id?: string; type?: string; data?: Record<string, unknown> }
  try {
    event = JSON.parse(rawBody) as {
      id?: string
      type?: string
      data?: Record<string, unknown>
    }
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const eventType = typeof event.type === "string" ? event.type.trim() : ""
  if (!HANDLED_EVENTS.has(eventType)) {
    return Response.json({ ok: true, ignored: true })
  }

  try {
    const result = await handleWhopWebhook(event)
    return Response.json({ ok: true, ...result })
  } catch (err) {
    console.error("[v0] Whop webhook error:", {
      eventId: event.id,
      eventType,
      err,
    })
    return Response.json({ error: "Webhook processing failed" }, { status: 500 })
  }
}
