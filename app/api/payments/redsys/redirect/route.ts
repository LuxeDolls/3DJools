import { NextResponse } from "next/server"
import { isLocale, type Locale } from "@/lib/i18n/config"
import { localizedPath } from "@/lib/i18n/paths"
import { getOrderByOrderNumber } from "@/lib/orders/queries"
import { parseOrderNotes } from "@/lib/orders/notes"
import {
  REDSYS_CHECKOUT_ENABLED,
  buildRedsysRedirectForm,
  redsysConfigured,
  verifyRedsysBridgeParams,
} from "@/lib/payments/redsys"

export const dynamic = "force-dynamic"
export const preferredRegion = ["fra1"]

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

/**
 * Renders an auto-submitting POST form to Redsys Virtual POS (`realizarPago`).
 * The query string is HMAC-signed by our server and bound to a specific order + Redsys attempt ID.
 */
export async function GET(request: Request) {
  const url = new URL(request.url)
  const orderNumber = url.searchParams.get("order")?.trim() ?? ""
  const redsysOrderId = url.searchParams.get("rid")?.trim() ?? ""
  const rawLocale = url.searchParams.get("locale")?.trim() ?? "en"
  const exp = url.searchParams.get("exp")?.trim() ?? ""
  const sig = url.searchParams.get("sig")?.trim() ?? ""
  const locale: Locale = isLocale(rawLocale) ? rawLocale : "en"

  if (
    !REDSYS_CHECKOUT_ENABLED ||
    !redsysConfigured() ||
    !verifyRedsysBridgeParams({ orderNumber, redsysOrderId, locale: rawLocale, exp, sig })
  ) {
    return NextResponse.redirect(new URL(localizedPath(locale, "/checkout?error=redsys_unavailable"), url.origin), 303)
  }

  const order = await getOrderByOrderNumber(orderNumber)
  if (!order || order.paymentMethod !== "redsys") {
    return NextResponse.redirect(new URL(localizedPath(locale, "/checkout?error=order_failed"), url.origin), 303)
  }

  const orderPage = localizedPath(locale, `/order/${encodeURIComponent(order.orderNumber)}`)
  if (order.status !== "awaiting_payment") {
    return NextResponse.redirect(new URL(orderPage, url.origin), 303)
  }

  const notes = parseOrderNotes(order.notes)
  const knownIds = (notes.redsys_order_ids ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
  if (!knownIds.includes(redsysOrderId) && notes.redsys_last_order_id !== redsysOrderId) {
    return NextResponse.redirect(new URL(orderPage, url.origin), 303)
  }

  const firstItem = order.items[0]?.productName
  const productDescription =
    firstItem && order.items.length > 1
      ? `${firstItem} (+${order.items.length - 1})`
      : firstItem || `Order ${order.orderNumber}`

  try {
    const payload = buildRedsysRedirectForm({
      orderNumber: order.orderNumber,
      redsysOrderId,
      amountCents: order.totalCents,
      locale,
      productDescription,
    })

    const html = `<!doctype html>
<html lang="${escapeAttr(locale)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <title>Redirecting to secure payment…</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0;padding:24px}
    .card{max-width:420px;width:100%;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:28px;text-align:center;box-shadow:0 1px 3px rgba(15,23,42,.06)}
    h1{font-size:18px;margin:0 0 8px}
    p{font-size:14px;color:#475569;margin:0 0 20px;line-height:1.5}
    button{background:#0f172a;color:#fff;border:0;border-radius:8px;padding:11px 18px;font-size:14px;font-weight:600;cursor:pointer}
  </style>
</head>
<body>
  <div class="card">
    <h1>Redirecting to secure payment…</h1>
    <p>Please wait while we connect you to the bank payment page.</p>
    <form id="redsys-form" method="post" action="${escapeAttr(payload.actionUrl)}" accept-charset="UTF-8">
      <input type="hidden" name="Ds_SignatureVersion" value="${escapeAttr(payload.envelope.Ds_SignatureVersion)}">
      <input type="hidden" name="Ds_MerchantParameters" value="${escapeAttr(payload.envelope.Ds_MerchantParameters)}">
      <input type="hidden" name="Ds_Signature" value="${escapeAttr(payload.envelope.Ds_Signature)}">
      <button type="submit">Continue to payment</button>
    </form>
  </div>
  <script>document.getElementById("redsys-form").submit();</script>
</body>
</html>`

    return new NextResponse(html, {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store, no-cache, must-revalidate",
        "referrer-policy": "no-referrer",
      },
    })
  } catch (err) {
    console.error("[v0] Redsys redirect form error:", err)
    return NextResponse.redirect(new URL(`${orderPage}?card=failed`, url.origin), 303)
  }
}
