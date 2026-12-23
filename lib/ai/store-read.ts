import "server-only"
import { and, count, desc, eq, ilike, isNull, or, sum, type AnyColumn } from "drizzle-orm"
import { db } from "@/lib/db"
import {
  orders as o,
  products as p,
  contactMessages as m,
  chatConversations as c,
  chatMessages as h,
  installmentApplications as a,
  paymentLinkRequests as l,
  ownerActions as log,
  orderItems as i,
  shipmentEvents as s,
} from "@/lib/db/schema"
import { isPaymentLinkEnabled } from "@/lib/payments/payment-link"
import type { Command } from "./commands"

const money = (n: number, currency = "EUR") => `${(n / 100).toFixed(2)} ${currency}`
export async function readStore(
  { section, query = "", page = 1 }: Extract<Command, { op: "list" }>,
  owner: string,
) {
  const offset = (page - 1) * 8
  const match = (...cols: AnyColumn[]) =>
    query ? or(...cols.map((col) => ilike(col, `%${query.replace(/[\\%_]/g, "\\$&")}%`))) : undefined
  const lines = (rows: string[]) =>
    rows.length ? `${section} · стр. ${page}\n${rows.join("\n\n")}` : "Ничего не найдено."
  switch (section) {
    case "backups":
      return "Резервные копии: https://3deureka.com/admin/backups"
    case "documents":
      return "Документы доступны после входа: https://3deureka.com/admin/applications"
    case "settings":
      return `Оплата по ссылке: ${(await isPaymentLinkEnabled()) ? "включена" : "отключена"}. Настройки и доступы — только в панели управления. https://3deureka.com/admin/payment-links`
    case "audit":
      return lines(
        (
          await db
            .select({ op: log.operation, state: log.state, date: log.createdAt })
            .from(log)
            .where(eq(log.ownerId, owner))
            .orderBy(desc(log.createdAt))
            .limit(8)
            .offset(offset)
        ).map((r) => `${r.date.toISOString()} ${r.op}: ${r.state}`),
      )
    case "summary":
      return (
        "Активные записи заказов по статусам (не выручка)\n" +
        (
          await db
            .select({ status: o.status, n: count(), amount: sum(o.totalCents), currency: o.currency })
            .from(o)
            .where(isNull(o.archivedAt))
            .groupBy(o.status, o.currency)
        )
          .map((r) => `${r.status}: ${r.n} · ${money(Number(r.amount), r.currency)}`)
          .join("\n")
      )
    case "products":
      return lines(
        (
          await db
            .select({
              slug: p.slug,
              name: p.name,
              stock: p.stock,
              price: p.priceCents,
              archived: p.archived,
              description: p.description,
              images: p.images,
            })
            .from(p)
            .where(match(p.name, p.slug, p.productId, p.brandSlug))
            .orderBy(desc(p.updatedAt), p.slug)
            .limit(8)
            .offset(offset)
        ).map(
          (r) =>
            `${r.slug} · ${r.name}\n${money(r.price)} · ${r.stock} шт. ${r.archived ? "архив" : ""}${query === r.slug ? "\n" + r.description + "\n" + r.images.join("\n") : ""}`,
        ),
      )
    case "applications":
      return lines(
        (
          await db
            .select({
              ref: a.applicationRef,
              status: a.status,
              amount: a.totalAmountCents,
              currency: a.currency,
              email: a.email,
            })
            .from(a)
            .where(and(isNull(a.archivedAt), match(a.applicationRef, a.email)))
            .orderBy(desc(a.createdAt))
            .limit(8)
            .offset(offset)
        ).map((r) => `${r.ref} · ${r.status} · ${money(r.amount, r.currency)} · ${r.email}`),
      )
    case "links":
      return lines(
        (
          await db
            .select({
              id: l.id,
              number: l.orderNumber,
              status: l.status,
              amount: l.amountCents,
              currency: l.currency,
              note: l.adminNotes,
            })
            .from(l)
            .where(match(l.id, l.orderNumber))
            .orderBy(desc(l.updatedAt))
            .limit(8)
            .offset(offset)
        ).map((r) => `${r.id} · ${r.number} · ${r.status} · ${money(r.amount, r.currency)}\n${r.note ?? ""}`),
      )
    case "messages":
      return lines(
        (
          await db
            .select({ id: m.id, status: m.status, email: m.email, subject: m.subject, text: m.message })
            .from(m)
            .where(and(isNull(m.archivedAt), match(m.id, m.email, m.subject, m.name)))
            .orderBy(desc(m.createdAt))
            .limit(8)
            .offset(offset)
        ).map(
          (r) =>
            `${r.id} · ${r.status} · ${r.email}\n${r.subject}\n${r.id === query ? r.text : r.text.slice(0, 200)}`,
        ),
      )
    case "chats": {
      const chats = await db
        .select({ id: c.id, email: c.visitorEmail, mode: c.mode, unread: c.unreadForAdmin })
        .from(c)
        .where(and(isNull(c.archivedAt), match(c.id, c.visitorName, c.visitorEmail)))
        .orderBy(desc(c.lastMessageAt))
        .limit(8)
        .offset(query ? 0 : offset)
      if (chats.some((x) => x.id === query))
        return lines(
          (
            await db
              .select({ role: h.role, text: h.content })
              .from(h)
              .where(eq(h.conversationId, query))
              .orderBy(desc(h.createdAt))
              .limit(8)
              .offset(offset)
          )
            .reverse()
            .map((r) => `${r.role}: ${r.text}`),
        )
      return lines(chats.map((r) => `${r.id} · ${r.email ?? "гость"} · ${r.mode}${r.unread ? " · новое" : ""}`))
    }
    default: {
      const rows = await db
        .select({
          id: o.id,
          number: o.orderNumber,
          date: o.createdAt,
          email: o.email,
          name: o.shippingName,
          amount: o.totalCents,
          currency: o.currency,
          track: o.trackingNumber,
          carrier: o.carrier,
          status: o.status,
        })
        .from(o)
        .where(
          and(isNull(o.archivedAt), match(o.orderNumber, o.shippingName, o.email, o.status, o.trackingNumber)),
        )
        .orderBy(desc(o.createdAt))
        .limit(8)
        .offset(offset)
      const info = lines(
        rows.map(
          (r) =>
            `${r.number} · ${r.date.toISOString().slice(0, 10)} · ${r.status} · ${money(r.amount, r.currency)}\n${r.name ?? ""} ${r.email} ${r.carrier ?? ""} ${r.track ?? ""}`,
        ),
      )
      const order = rows.find((r) => r.number === query)
      if (!order) return info
      const items = await db.select({ name: i.productName, n: i.quantity }).from(i).where(eq(i.orderId, order.id))
      const history = await db
        .select({ date: s.createdAt, status: s.status, location: s.location })
        .from(s)
        .where(eq(s.orderId, order.id))
        .orderBy(desc(s.createdAt))
        .limit(20)
      return [
        info,
        ...items.map((r) => `${r.n} × ${r.name}`),
        ...history.map((r) => `${r.date.toISOString()} ${r.status} ${r.location ?? ""}`),
      ].join("\n")
    }
  }
}
