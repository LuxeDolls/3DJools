import { z } from "zod"
import { CARRIERS, SHIPMENT_STATUSES } from "@/lib/shipping/tracking"

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,150}$/)
const body = z
  .string()
  .trim()
  .min(1)
  .max(1800)
  .regex(/^[^\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]*$/)
const line = body.max(140).regex(/^[^\r\n]+$/)
const image = z
  .string()
  .max(400)
  .regex(/^(?:https:\/\/3deureka\.com)?\/(?:media\/products|products)\/[a-zA-Z0-9_/-]+\.(?:png|jpe?g|webp|avif)$/i)
const fields = z.strictObject({
  name: line,
  priceCents: z.int().positive().max(100000000),
  stock: z.int().nonnegative().max(1000000),
  description: body,
  shortDescription: body.max(320),
  images: z.array(image).min(1).max(10),
})
export const command = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("answer"), text: body }),
  z.strictObject({
    op: z.literal("list"),
    section: z.enum([
      "orders",
      "shipments",
      "clients",
      "messages",
      "chats",
      "products",
      "links",
      "applications",
      "summary",
      "audit",
      "backups",
      "documents",
      "settings",
    ]),
    query: line.optional(),
    page: z.int().min(1).max(10000).optional(),
  }),
  z.strictObject({ op: z.literal("email"), source: z.enum(["order", "message"]), id, subject: line, text: body }),
  z.strictObject({ op: z.literal("reply"), id, text: body }),
  z.strictObject({ op: z.literal("mode"), id, mode: z.enum(["human", "ai"]) }),
  z.strictObject({ op: z.literal("message"), id, status: z.enum(["new", "read", "resolved"]) }),
  z.strictObject({
    op: z.literal("status"),
    id,
    status: z.enum(["processing", "shipped", "delivered", "cancelled"]),
  }),
  z.strictObject({ op: z.literal("track"), id, number: id, carrier: z.enum(CARRIERS) }),
  z.strictObject({
    op: z.literal("event"),
    id,
    status: z.enum(SHIPMENT_STATUSES),
    carrier: z.enum(CARRIERS),
    location: line.max(120),
    comment: body.max(500).optional(),
  }),
  z.strictObject({ op: z.literal("block"), id, reason: line }),
  z.strictObject({ op: z.literal("unblock"), id }),
  z.strictObject({ op: z.literal("remind"), id }),
  z.strictObject({ op: z.literal("automation") }),
  z.strictObject({ op: z.literal("reminders") }),
  z.strictObject({
    op: z.literal("create"),
    product: fields.extend({
      brandSlug: id,
      category: z.enum(["printers", "accessories", "scanners", "laser-engravers", "filaments", "resins"]),
      weightKg: z.number().positive().max(5000),
    }),
  }),
  z.strictObject({
    op: z.literal("edit"),
    id,
    patch: fields
      .partial()
      .extend({
        archived: z.boolean().optional(),
        featured: z.boolean().optional(),
        bestseller: z.boolean().optional(),
      })
      .refine((p) => Object.keys(p).length > 0),
  }),
  z.strictObject({
    op: z.literal("decision"),
    id,
    decision: z.enum(["approved", "rejected"]),
    notes: line.optional(),
  }),
  z.strictObject({ op: z.literal("note"), id, text: body }),
  z.strictObject({
    op: z.literal("link"),
    id,
    url: z
      .string()
      .max(550)
      .regex(/^https:\/\/(buy\.stripe\.com|checkout\.stripe\.com|www\.paypal\.com)\/[a-zA-Z0-9_/?&=.-]+$/),
  }),
  z.strictObject({ op: z.literal("disableLinks") }),
])
export type Command = z.infer<typeof command>
export type Mutation = Exclude<Command, { op: "answer" | "list" }>
export class Notice extends Error {}
export function check(ok: unknown, message = "Операция недоступна для текущего состояния."): asserts ok {
  if (!ok) throw new Notice(message)
}
export function allowedTransition(from: string, to: string) {
  return (
    (to === "cancelled" && ["pending", "awaiting_payment"].includes(from)) ||
    (to === "processing" && from === "paid") ||
    (to === "shipped" && ["processing", "paid"].includes(from)) ||
    (to === "delivered" && from === "shipped")
  )
}
export function htmlBody(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\n", "<br>")
}
