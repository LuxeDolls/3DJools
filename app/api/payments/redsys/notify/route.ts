import { handleRedsysNotification, redsysConfigured } from "@/lib/payments/redsys"

export const dynamic = "force-dynamic"
export const maxDuration = 60
export const preferredRegion = ["fra1"]

const MAX_BODY_BYTES = 65536

function parseUrlEncodedUnique(rawBody: string): Record<string, string> | null {
  const params = new URLSearchParams(rawBody)
  const out: Record<string, string> = {}
  for (const [key, value] of params.entries()) {
    // Reject duplicate outer fields per Redsys hardening guide.
    if (Object.hasOwn(out, key)) return null
    out[key] = value
  }
  return out
}

export async function POST(request: Request) {
  if (!redsysConfigured()) {
    console.error("[v0] Redsys notify rejected: Redsys is not configured")
    return Response.json({ error: "Redsys not configured" }, { status: 503 })
  }

  const contentLengthHeader = request.headers.get("content-length")
  if (contentLengthHeader && Number(contentLengthHeader) > MAX_BODY_BYTES) {
    return Response.json({ error: "Payload too large" }, { status: 413 })
  }

  const rawBody = await request.text()
  if (!rawBody || Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
    return Response.json({ error: "Invalid payload size" }, { status: 400 })
  }

  const contentType = (request.headers.get("content-type") ?? "").toLowerCase()
  let envelope: Record<string, unknown> | null = null

  if (contentType.includes("application/json")) {
    try {
      const parsed = JSON.parse(rawBody) as unknown
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        envelope = parsed as Record<string, unknown>
      }
    } catch {
      return Response.json({ error: "Invalid JSON" }, { status: 400 })
    }
  } else {
    envelope = parseUrlEncodedUnique(rawBody)
  }

  if (
    !envelope ||
    typeof envelope.Ds_SignatureVersion !== "string" ||
    typeof envelope.Ds_MerchantParameters !== "string" ||
    typeof envelope.Ds_Signature !== "string"
  ) {
    return Response.json({ error: "Missing or duplicate Redsys fields" }, { status: 400 })
  }

  try {
    const result = await handleRedsysNotification(envelope)
    return Response.json(result, { status: 200 })
  } catch (err) {
    console.error("[v0] Redsys notification rejected:", err instanceof Error ? err.message : err)
    return Response.json({ error: "Invalid Redsys notification" }, { status: 400 })
  }
}
