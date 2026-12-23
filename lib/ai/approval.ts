import "server-only"
import { randomUUID } from "node:crypto"
import { and, eq, gt, lt } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/lib/db"
import { ownerActions as log, storeSettings as settings } from "@/lib/db/schema"
import { interpret, ownerUpdate } from "./owner"
import { command, check, Notice } from "./commands"
import { readStore } from "./store-read"
import { prepare } from "./store-write"
import { models } from "./cases"

const pauseKey = "owner_bot_paused"
const pending = z.object({ request: command, fingerprint: z.string(), messageId: z.int().positive() })
export type Delivery = (text: string, token?: string) => Promise<number>
async function enabled() {
  const [setting] = await db.select({ value: settings.value }).from(settings).where(eq(settings.key, pauseKey))
  check(setting?.value !== "true", "Команды отключены. /resume — возобновить.")
}
export async function handleUpdate(owner: string, u: NonNullable<ReturnType<typeof ownerUpdate>>, send: Delivery) {
  if (process.env.VERCEL_ENV !== "production" || !owner || owner !== process.env.TELEGRAM_CHAT_ID) return
  const id = randomUUID(),
    cutoff = new Date(Date.now() - 600000)
  const mine = eq(log.ownerId, owner)
  const [fresh] = await db
    .insert(log)
    .values({ id, ownerId: owner, updateId: String(u.update_id), operation: "request", state: "received" })
    .onConflictDoNothing()
    .returning({ id: log.id })
  if (!fresh) return
  const record = async (key: string, state: string, operation?: string, payload: unknown = null) => {
    await db
      .update(log)
      .set({ state, operation, payload })
      .where(and(mine, eq(log.id, key)))
  }
  let claimed: string | undefined
  try {
    await db
      .update(log)
      .set({ state: "expired", payload: null })
      .where(and(mine, eq(log.state, "pending"), lt(log.createdAt, cutoff)))
    if ("message" in u && ["/pause", "/resume"].includes(u.message.text)) {
      const pause = u.message.text === "/pause",
        value = String(pause)
      await db
        .insert(settings)
        .values({ key: pauseKey, value })
        .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } })
      if (pause)
        await db
          .update(log)
          .set({ state: "cancelled", payload: null })
          .where(and(mine, eq(log.state, "pending")))
      await record(id, "done", u.message.text)
      await send(pause ? "Команды отключены. Ожидающие действия отменены." : "Команды доступны. /help")
      return
    }
    await enabled()
    if ("callback_query" in u) {
      const [action, key] = u.callback_query.data.split(":")
      const target = and(mine, eq(log.id, key), eq(log.state, "pending"), gt(log.createdAt, cutoff))
      const [row] = await db.select({ payload: log.payload }).from(log).where(target)
      check(row, "Подтверждение уже использовано или истекло.")
      const { request, fingerprint, messageId } = pending.parse(row.payload)
      check(messageId === u.callback_query.message.message_id && request.op !== "list" && request.op !== "answer")
      const [lock] = await db
        .update(log)
        .set({ state: action === "no" ? "cancelled" : "running", payload: null })
        .where(target)
        .returning({ id: log.id })
      check(lock, "Уже обработано.")
      await record(id, "done", action)
      if (action === "no") {
        await send("Отменено.")
        return
      }
      claimed = key
      const proposal = await prepare(request)
      check(proposal.fingerprint === fingerprint, "Данные изменились. Создайте новый запрос.")
      await enabled()
      const result = await proposal.execute()
      await record(key, "done")
      claimed = undefined
      await send(result)
      return
    }
    const request = await interpret(u.message.text, models.Flash)
    if (request.op === "answer" || request.op === "list") {
      const text = request.op === "answer" ? request.text : await readStore(request, owner)
      await record(id, "done", request.op === "list" ? request.section : "answer")
      await send(text)
      return
    }
    const { text, fingerprint } = await prepare(request)
    check(text.length < 3700, "Предпросмотр слишком длинный. Разделите изменения.")
    const messageId = await send(`Подтвердить в течение 10 минут? · ${request.op}\n\n${text}`, id)
    await record(id, "pending", request.op, { request, fingerprint, messageId })
  } catch (e) {
    await record(claimed ?? id, claimed ? "unconfirmed" : "rejected")
    await send(
      e instanceof Notice
        ? e.message
        : claimed
          ? "Результат не подтверждён. Проверьте админку перед повтором."
          : e instanceof z.ZodError || e instanceof SyntaxError
            ? "Проверьте команду, параметры и адрес получателя. /help"
            : "Не удалось обработать запрос. Проверьте /audit.",
    )
  }
}
