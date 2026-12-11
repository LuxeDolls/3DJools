import "server-only"

import { and, eq, isNull, lte } from "drizzle-orm"
import { db } from "@/lib/db"
import { orders } from "@/lib/db/schema"
import { updateOrderStatus } from "@/lib/orders/queries"

/**
 * Business days an order spends in "processing" (picking, packing, courier
 * handover) before it automatically moves to "shipped". Saturday and Sunday
 * in Europe/Brussels do not count. This only removes the need for an admin
 * to click through each order by hand.
 */
export const AUTO_SHIP_AFTER_DAYS = 3
const BUSINESS_DAY_MS = 24 * 60 * 60 * 1000
const HOUR_MS = 60 * 60 * 1000

function isBrusselsWeekend(date: Date): boolean {
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Brussels",
    weekday: "short",
  }).format(date)
  return weekday === "Sat" || weekday === "Sun"
}

/** True once `businessDays` of weekday time have elapsed since processing started. */
export function processingReadyToShip(
  processingSince: Date,
  now = new Date(),
  businessDays = AUTO_SHIP_AFTER_DAYS,
): boolean {
  const needed = businessDays * BUSINESS_DAY_MS
  let counted = 0
  let cursor = processingSince.getTime()
  const end = now.getTime()
  while (cursor < end && counted < needed) {
    const next = Math.min(cursor + HOUR_MS, end)
    if (!isBrusselsWeekend(new Date(cursor))) counted += next - cursor
    cursor = next
  }
  return counted >= needed
}

export type OrderAutomationResult = {
  movedToProcessing: string[]
  movedToShipped: string[]
}

/**
 * Advances real orders through the fulfillment pipeline on a timer:
 *  - "paid" → "processing" as soon as this runs after payment clears.
 *  - "processing" → "shipped" once AUTO_SHIP_AFTER_DAYS business days have passed.
 *    Weekend hours in Europe/Brussels are skipped.
 *
 * Every transition goes through `updateOrderStatus`, so it assigns a real
 * tracking number through the existing courier/DHL/DPD handoff
 * (`ensureShipmentOnShip`) and sends the same customer email an admin
 * triggers by changing the status manually. This does not invent shipments,
 * statuses, or delays beyond the real processing window above — it only
 * automates the existing manual admin workflow.
 */
export async function runOrderAutomation(): Promise<OrderAutomationResult> {
  const movedToProcessing: string[] = []
  const movedToShipped: string[] = []

  const paidOrders = await db
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.status, "paid"), isNull(orders.archivedAt)))
  for (const { id } of paidOrders) {
    await updateOrderStatus(id, "processing")
    movedToProcessing.push(id)
  }

  const earliest = new Date(Date.now() - AUTO_SHIP_AFTER_DAYS * BUSINESS_DAY_MS)
  const processing = await db
    .select({ id: orders.id, updatedAt: orders.updatedAt })
    .from(orders)
    .where(and(eq(orders.status, "processing"), isNull(orders.archivedAt), lte(orders.updatedAt, earliest)))
  for (const order of processing) {
    if (!processingReadyToShip(order.updatedAt)) continue
    await updateOrderStatus(order.id, "shipped")
    movedToShipped.push(order.id)
  }

  return { movedToProcessing, movedToShipped }
}
