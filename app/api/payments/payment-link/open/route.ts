import { NextResponse } from "next/server"
import {
  recordPaymentLinkOpened,
  verifyPaymentLinkTrackingToken,
} from "@/lib/payments/payment-link"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url)
  const token = searchParams.get("token")
  const requestId = verifyPaymentLinkTrackingToken(token)

  if (!requestId) {
    return NextResponse.json({ error: "Invalid or malformed payment link token" }, { status: 400 })
  }

  const targetUrl = await recordPaymentLinkOpened(requestId)
  if (!targetUrl) {
    return NextResponse.json({ error: "Payment link not found" }, { status: 404 })
  }

  return NextResponse.redirect(targetUrl, {
    status: 302,
    headers: {
      "cache-control": "no-store, no-cache, must-revalidate",
      "referrer-policy": "no-referrer",
    },
  })
}
