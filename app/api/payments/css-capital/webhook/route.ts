import { timingSafeEqual } from "node:crypto"
import { handleCssCapitalWebhook } from "@/lib/payments/css-capital"

export const dynamic = "force-dynamic"
export const maxDuration = 60
export const preferredRegion = ["fra1"]

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

function isAuthorized(request: Request): boolean {
  const secret = process.env.CSS_CAPITAL_WEBHOOK_SECRET?.trim()
  if (!secret) {
    // When no separate webhook secret is configured, handleCssCapitalWebhook still
    // verifies the payment state directly against CSS Capital's authenticated Status API.
    return true
  }
  const headerSecret =
    request.headers.get("x-webhook-secret")?.trim() ||
    request.headers.get("x-api-key")?.trim() ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ||
    ""
  return Boolean(headerSecret) && safeEqual(headerSecret, secret)
}

export async function POST(request: Request) {
  if (!isAuthorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 })
  }

  let body: { payment_id?: string; status?: string }
  try {
    body = (await request.json()) as { payment_id?: string; status?: string }
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 })
  }

  try {
    const result = await handleCssCapitalWebhook(body)
    return Response.json({ ok: true, ...result })
  } catch (err) {
    console.error("[v0] CSS Capital webhook error:", {
      paymentId: body.payment_id,
      status: body.status,
      err,
    })
    return Response.json({ error: "Webhook processing failed" }, { status: 500 })
  }
}
