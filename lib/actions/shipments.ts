"use server"
import * as services from "../shipments-service"

import { isAdmin } from "@/lib/admin-auth"
import { getOrderById } from "@/lib/orders/queries"
import { getShipmentEvents, listShipmentOrders } from "@/lib/shipping/events"

async function assertAdmin() {
  if (!(await isAdmin())) throw new Error("Unauthorized")
}

export async function searchShipmentOrders(query: string) {
  await assertAdmin()
  const rows = await listShipmentOrders(query)
  return rows.map(toShipmentOrder)
}

export async function getShipmentDetail(orderId: string) {
  await assertAdmin()
  const order = await getOrderById(orderId)
  if (!order) return null
  const events = await getShipmentEvents(orderId)
  return {
    order: toShipmentOrder(order),
    events: events.map((event) => ({
      id: event.id,
      status: event.status,
      location: event.location,
      comment: event.comment,
      carrier: event.carrier,
      createdAt: event.createdAt.toISOString(),
    })),
  }
}

export async function addShipmentEvent(input: {
  orderId: string
  status: string
  location: string
  comment: string
  carrier: string
}): Promise<{ ok: boolean; error?: string; emailed?: boolean }> {
  await assertAdmin()
  return services.addShipmentEvent(input)
}

function toShipmentOrder(order: {
  id: string
  orderNumber: string
  email: string
  status: string
  shippingName: string | null
  shippingCity: string | null
  shippingCountry: string | null
  trackingNumber: string | null
  trackingUrl: string | null
  carrier: string | null
  totalCents: number
  updatedAt: Date
}) {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    email: order.email,
    status: order.status,
    shippingName: order.shippingName,
    shippingCity: order.shippingCity,
    shippingCountry: order.shippingCountry,
    trackingNumber: order.trackingNumber,
    trackingUrl: order.trackingUrl,
    carrier: order.carrier,
    totalCents: order.totalCents,
    updatedAt: order.updatedAt.toISOString(),
  }
}
