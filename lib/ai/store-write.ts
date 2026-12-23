import "server-only"
import { createHash } from "node:crypto"
import { and, eq, inArray, isNull, getTableColumns, sql } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import {
  orders as o,
  products as p,
  brands,
  contactMessages as m,
  chatConversations as c,
  installmentApplications as a,
  paymentLinkRequests as l,
} from "@/lib/db/schema"
import { blockCustomerForOrder, createProduct, decideApplication, sendAdminReply } from "@/lib/admin-service"
import { addShipmentEvent } from "@/lib/shipments-service"
import { getOrderById, updateOrderStatus, updateOrderTracking } from "@/lib/orders/queries"
import { processingReadyToShip } from "@/lib/orders/automation"
import { sendPaymentReminderEmail } from "@/lib/email/order-emails"
import { sendEmail } from "@/lib/email/send"
import { updateMessageStatus } from "@/lib/contact/queries"
import { setConversationMode } from "@/lib/chat/queries"
import { unblockCustomer } from "@/lib/security/blocked-customers"
import {
  isPaymentLinkEnabled,
  savePaymentLinkAdminNotes,
  sendPaymentLink,
  setPaymentLinkEnabled,
} from "@/lib/payments/payment-link"
import { allowedTransition, check, htmlBody, type Mutation } from "./commands"

function proposal(text: string, version: unknown, run: () => Promise<unknown>) {
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([text, version]))
    .digest("hex")
  return {
    text,
    fingerprint,
    async execute() {
      const result = await run()
      if (result && typeof result === "object") {
        if (
          ("ok" in result && !result.ok) ||
          ("sent" in result && !result.sent) ||
          ("emailed" in result && !result.emailed) ||
          ("emailSent" in result && !result.emailSent)
        )
          throw Error("Not confirmed")
        if ("slug" in result) return `Создан товар: ${result.slug}`
      }
      return "Операция выполнена."
    },
  }
}
function mail(email: string, version: unknown, r: Extract<Mutation, { op: "email" }>) {
  const to = z.email().parse(email)
  return proposal(`Email → ${to} (${r.id})\nТема: ${r.subject}\n\n${r.text}`, version, () =>
    sendEmail({ to, subject: r.subject, text: r.text, html: htmlBody(r.text) }),
  )
}
const unpaid = ["pending", "awaiting_payment"]
async function remind(id: string) {
  const order = await getOrderById(id)
  check(order && !order.archivedAt && unpaid.includes(order.status))
  return sendPaymentReminderEmail(order)
}
export async function prepare(r: Mutation) {
  if (r.op === "automation" || r.op === "reminders") {
    const auto = r.op === "automation"
    const rows = await db
      .select({ id: o.id, n: o.orderNumber, status: o.status, email: o.email, date: o.updatedAt })
      .from(o)
      .where(
        and(
          isNull(o.archivedAt),
          inArray(o.status, auto ? ["paid", "processing"] : ["pending", "awaiting_payment"]),
        ),
      )
      .orderBy(o.id)
    const group = rows.filter((x) => x.status !== "processing" || processingReadyToShip(x.date))
    check(group.length, "Нет подходящих заказов.")
    check(group.length <= 15, "Более 15 заказов. Используйте админку.")
    const next = (status: string) => (status === "paid" ? "processing" : "shipped")
    return proposal(
      `Штатные уведомления (${group.length}):\n` +
        group
          .map(
            (x) =>
              `${x.n} ${z.email().parse(x.email)}: ${x.status} → ${auto ? next(x.status) : "напоминание об оплате"}`,
          )
          .join("\n"),
      group,
      async () => {
        for (const x of group) {
          if (auto) await updateOrderStatus(x.id, next(x.status), x.status)
          else if (!(await remind(x.id)).sent) throw Error("Delivery uncertain")
        }
      },
    )
  }
  if (r.op === "create") {
    const v = r.product
    check(
      (await db.select({ slug: brands.slug }).from(brands).where(eq(brands.slug, v.brandSlug))).length,
      "Бренд не найден.",
    )
    return proposal("Опубликовать новый товар (цена в центах):\n" + JSON.stringify(v, null, 2), v, () =>
      createProduct({
        ...v,
        technology: null,
        useCases: [],
        availability: v.stock ? "in_stock" : "out_of_stock",
        gtin: null,
        ean: null,
        mpn: "",
        highlights: [],
        specs: [],
        featured: false,
        bestseller: false,
        compareAtCents: null,
        buildVolumeMm: null,
      }),
    )
  }
  if (r.op === "edit") {
    const version = sql<string>`xmin::text`
    const [row] = await db.select({...getTableColumns(p),version}).from(p).where(eq(p.slug, r.id))
    check(row && row.category !== "spare-parts")
    const patch = {
      ...r.patch,
      ...(r.patch.priceCents ? { compareAtCents: null, saleEndsAt: null } : {}),
      ...(r.patch.stock !== undefined
        ? { availability: r.patch.stock ? ("in_stock" as const) : ("out_of_stock" as const) }
        : {}),
    }
    const changes = Object.entries(patch).map(
      ([key, v]) => `${key}: ${JSON.stringify(row[key as keyof typeof row])} → ${JSON.stringify(v)}`,
    )
    return proposal(`${row.slug} · цены в центах, тексты EN\n${changes.join("\n")}`, row.version, async () => {
      const result = await db
        .update(p)
        .set({ ...patch, updatedAt: new Date() })
        .where(and(eq(p.slug, row.slug), eq(version, row.version)))
        .returning({ id: p.id })
      check(result.length)
      revalidatePath("/", "layout")
    })
  }
  if (r.op === "reply" || r.op === "mode") {
    const [row] = await db
      .select({ mode: c.mode, date: c.lastMessageAt, email: c.visitorEmail })
      .from(c)
      .where(and(eq(c.id, r.id), isNull(c.archivedAt)))
    check(row)
    return proposal(
      `Чат ${r.id} · ${row.email ?? "гость"} · ${row.mode} → ${r.op === "mode" ? r.mode : "human\n\n" + r.text}`,
      row,
      () => (r.op === "reply" ? sendAdminReply(r.id, r.text) : setConversationMode(r.id, r.mode)),
    )
  }
  if (r.op === "message" || (r.op === "email" && r.source === "message")) {
    const [row] = await db
      .select({ status: m.status, email: m.email })
      .from(m)
      .where(and(eq(m.id, r.id), isNull(m.archivedAt)))
    check(row)
    return r.op === "email"
      ? mail(row.email, row, r)
      : proposal(`Обращение ${r.id}: ${row.status} → ${r.status}`, row, () => updateMessageStatus(r.id, r.status))
  }
  if (r.op === "decision") {
    const [row] = await db
      .select({
        id: a.id,
        status: a.status,
        order: a.orderId,
        email: a.email,
        date: a.updatedAt,
        notes: a.adminNotes,
        amount: a.totalAmountCents,
        currency: a.currency,
      })
      .from(a)
      .where(and(eq(a.applicationRef, r.id), isNull(a.archivedAt)))
    check(row?.status === "pending")
    const order = row.order ? await getOrderById(row.order) : null
    check(
      !row.order ||
        (order &&
          !order.archivedAt &&
          ["pending", "awaiting_payment", "awaiting_approval"].includes(order.status)),
    )
    return proposal(
      `Заявка ${r.id} · ${row.amount / 100} ${row.currency}: pending → ${r.decision}\n${order ? `Заказ ${order.orderNumber}: ${order.status} → ${r.decision === "approved" ? "awaiting_payment" : "cancelled"}` : ""}\nУведомление: ${z.email().parse(row.email)}\nЗаметки: ${row.notes ?? "—"} → ${r.notes ?? "—"}`,
      [row, order?.updatedAt],
      () => decideApplication(row.id, r.decision, r.notes, true),
    )
  }
  if (r.op === "disableLinks") {
    check(await isPaymentLinkEnabled())
    return proposal("Оплата по ссылке: включено → отключено", true, () => setPaymentLinkEnabled(false))
  }
  if (r.op === "link" || r.op === "note") {
    const [row] = await db.select().from(l).where(eq(l.id, r.id))
    check(row)
    if (r.op === "note")
      return proposal(
        `${r.id} ${row.orderNumber} · заметки: ${row.adminNotes ?? "—"} → ${r.text}`,
        row.updatedAt,
        () => savePaymentLinkAdminNotes(r.id, r.text),
      )
    check(await isPaymentLinkEnabled(), "Способ оплаты отключён.")
    const order = await getOrderById(row.orderId)
    check(
      order &&
        !order.archivedAt &&
        unpaid.includes(order.status) &&
        row.status === "pending_details" &&
        order.totalCents === row.amountCents &&
        order.currency === row.currency &&
        order.email === row.customerEmail,
    )
    return proposal(
      `Ссылка для ${row.orderNumber} · ${row.amountCents / 100} ${row.currency} → ${z.email().parse(row.customerEmail)}\n${r.url}`,
      row.updatedAt,
      () =>
        sendPaymentLink({
          requestId: r.id,
          paymentLinkUrl: r.url,
          paymentInstructions: null,
          actor: "admin",
          forceResend: false,
        }),
    )
  }
  const [row] = await db
    .select({
      id: o.id,
      status: o.status,
      date: o.updatedAt,
      email: o.email,
      track: o.trackingNumber,
      url: o.trackingUrl,
      carrier: o.carrier,
    })
    .from(o)
    .where(and(eq(o.orderNumber, r.id), isNull(o.archivedAt)))
  check(row, "Заказ не найден. Укажите полный номер.")
  const label = `${r.id} · ${z.email().parse(row.email)} · ${row.status}`
  switch (r.op) {
    case "email":
      return mail(row.email, row, r)
    case "status":
      check(allowedTransition(row.status, r.status))
      return proposal(`${label} → ${r.status} + уведомление`, row, () =>
        updateOrderStatus(row.id, r.status, row.status),
      )
    case "block":
      check(unpaid.includes(row.status))
      return proposal(
        `${label} → отменить с уведомлением и заблокировать email, IP, имя, адрес, индекс: ${r.reason}`,
        row,
        () => blockCustomerForOrder(row.id, r.reason),
      )
    case "unblock":
      return proposal(`${label} → снять блокировку только email`, row, () => unblockCustomer(row.email))
    case "remind":
      check(unpaid.includes(row.status))
      return proposal(`${label} → письмо с напоминанием об оплате`, row, () => remind(row.id))
    case "track":
      check(["paid", "processing", "shipped"].includes(row.status))
      return proposal(
        `${label} → shipped, уведомление при смене статуса\n${row.carrier} ${row.track} ${row.url ?? ""} → ${r.carrier} ${r.number} без URL`,
        row,
        () => updateOrderTracking(row.id, { trackingNumber: r.number, carrier: r.carrier }, row.status),
      )
    case "event":
      check(["paid", "processing", "shipped"].includes(row.status))
      return proposal(
        `${label} → ${r.status === "delivered" ? "delivered" : "shipped"} + письмо\n${row.carrier} → ${r.carrier}: ${r.status} · ${r.location}\n${r.comment ?? ""}`,
        row,
        () =>
          addShipmentEvent({
            orderId: row.id,
            carrier: r.carrier,
            status: r.status,
            location: r.location,
            comment: r.comment ?? "",
          }),
      )
  }
}
