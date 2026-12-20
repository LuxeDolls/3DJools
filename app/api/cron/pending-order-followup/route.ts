import { timingSafeEqual } from "node:crypto"
import { and, gte, inArray, isNull, lte, ne } from "drizzle-orm"
import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { orderItems, orders } from "@/lib/db/schema"
import { sendPendingOrderFollowupEmail } from "@/lib/email/order-emails"
import { parseOrderNotes } from "@/lib/orders/notes"
import { getOrderById } from "@/lib/orders/queries"
import { syncCssCapitalOrderStatus } from "@/lib/payments/css-capital"
import { syncOnipayOrderStatus } from "@/lib/payments/onipay"
import { syncWhopOrderStatus } from "@/lib/payments/whop"
import { eq } from "drizzle-orm"

export const dynamic = "force-dynamic"
export const maxDuration = 60
export const preferredRegion = ["fra1"]

// Orders created before this rollout timestamp are never contacted.
const FOLLOWUP_CUTOFF = new Date("2026-12-10T11:00:00Z")
const FOLLOWUP_DELAY_MS = 60 * 60 * 1000
const UNPAID_STATUSES = ["pending", "awaiting_payment"] as const

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

function isAuthorized(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim()
  if (cronSecret) {
    const authHeader = request.headers.get("authorization") ?? ""
    return safeEqual(authHeader, `Bearer ${cronSecret}`)
  }
  const userAgent = request.headers.get("user-agent") ?? ""
  return request.headers.get("x-vercel-cron") === "1" || userAgent.startsWith("vercel-cron/")
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 })
  }

  const eligibleBefore = new Date(Date.now() - FOLLOWUP_DELAY_MS)
  const candidates = await db
    .select()
    .from(orders)
    .where(
      and(
        inArray(orders.status, [...UNPAID_STATUSES]),
        isNull(orders.followupSentAt),
        isNull(orders.archivedAt),
        ne(orders.email, ""),
        gte(orders.createdAt, FOLLOWUP_CUTOFF),
        lte(orders.createdAt, eligibleBefore),
      ),
    )
    .limit(25)

  const sent: string[] = []
  const failed: string[] = []

  for (const order of candidates) {
    const email = order.email.trim()
    if (!email) continue

    // If this is a CSS Capital order, re-verify live status first so we never
    // send an unpaid check-in to a customer whose payment already settled.
    if (
      order.paymentMethod === "css_capital" ||
      order.paymentMethod === "onipay" ||
      order.paymentMethod === "whop"
    ) {
      try {
        const full = await getOrderById(order.id)
        if (full) {
          const synced =
            order.paymentMethod === "onipay"
              ? await syncOnipayOrderStatus(full)
              : order.paymentMethod === "whop"
                ? await syncWhopOrderStatus(full)
                : await syncCssCapitalOrderStatus(full)
          if (synced.status !== "pending" && synced.status !== "awaiting_payment") {
            continue
          }
        }
      } catch (err) {
        console.error("[v0] Pending followup payment pre-check failed:", order.orderNumber, err)
      }
    }

    const claimed = await db
      .update(orders)
      .set({ followupSentAt: new Date() })
      .where(
        and(
          eq(orders.id, order.id),
          inArray(orders.status, [...UNPAID_STATUSES]),
          isNull(orders.followupSentAt),
        ),
      )
      .returning({ id: orders.id })

    if (claimed.length === 0) continue

    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id))
    const notesMap = parseOrderNotes(order.notes)
    const result = await sendPendingOrderFollowupEmail({
      orderNumber: order.orderNumber,
      locale: notesMap.checkout_locale ?? null,
      shippingCountry: order.shippingCountry,
      customerName: order.shippingName,
      email,
      totalCents: order.totalCents,
      items: items.map((item) => ({
        productName: item.productName,
        quantity: item.quantity,
        lineTotalCents: item.lineTotalCents,
      })),
    })

    if (result.sent) {
      sent.push(order.orderNumber)
    } else {
      await db.update(orders).set({ followupSentAt: null }).where(eq(orders.id, order.id))
      failed.push(order.orderNumber)
    }
  }

  return NextResponse.json({
    ok: true,
    checked: candidates.length,
    sent,
    failed,
  })
}
