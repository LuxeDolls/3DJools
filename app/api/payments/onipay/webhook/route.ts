import { createHmac, timingSafeEqual } from "node:crypto"
import { handleOnipayWebhook } from "@/lib/payments/onipay"

export const dynamic = "force-dynamic"
export const maxDuration = 60
export const preferredRegion = ["fra1"]

function verifySignature(rawBody: string, headerValue: string, secret: string): boolean {
  const received = headerValue.trim().replace(/^sha256=/i, "").toLowerCase()
  if (!/^[a-f0-9]{64}$/.test(received)) {
    return false
  }
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex")
  const bufA = Buffer.from(received, "hex")
  const bufB = Buffer.from(expected, "hex")
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

export async function POST(request: Request) {
  const secret = process.env.ONIPAY_WEBHOOK_SECRET?.trim()
  if (!secret) {
    console.error("[v0] OniPay webhook rejected: ONIPAY_WEBHOOK_SECRET is not configured")
    return Response.json({ error: "Webhook not configured" }, { status: 503 })
  }

  const rawBody = await request.text()
  const signature = request.headers.get("x-onipay-signature") ?? ""
  if (!verifySignature(rawBody, signature, secret)) {
    return Response.json({ error: "Invalid signature" }, { status: 401 })
  }

  let body: { id?: string; type?: string; created?: number; data?: Record<string, unknown> }
  try {
    body = JSON.parse(rawBody) as {
      id?: string
      type?: string
      created?: number
      data?: Record<string, unknown>
    }
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 })
  }

  const eventType = request.headers.get("x-onipay-event") || body.type || ""
  if (eventType !== "payment.succeeded" && eventType !== "payment.failed") {
    return Response.json({ ok: true, ignored: true })
  }

  try {
    const result = await handleOnipayWebhook(body)
    return Response.json({ ok: true, ...result })
  } catch (err) {
    console.error("[v0] OniPay webhook error:", {
      eventId: body.id,
      eventType,
      err,
    })
    return Response.json({ error: "Webhook processing failed" }, { status: 500 })
  }
}
