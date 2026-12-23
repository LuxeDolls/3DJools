"use client"

import { useState } from "react"
import { cases, models } from "@/lib/ai/cases"
import { cn } from "@/lib/utils"

type Run = {
  id: string
  model: string
  at: string
  ms: number
  microUSD?: number
  reply?: string
  escalate?: boolean
  inputTokens?: number
  outputTokens?: number
  error?: number | string
}
const price = (rows: Run[]) =>
  "$" + (rows.reduce((sum, r) => sum + (r.microUSD ?? 0), 0) / 1e6).toFixed(5)
const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} с`

function Comparison({
  rows,
  item,
}: {
  rows: Run[]
  item: (typeof cases)[number]
}) {
  return (
    <article className="min-w-0 rounded-xl border bg-card p-5 text-card-foreground">
      <p className="text-sm text-muted-foreground">
        {item.id} · {item.channel} · {item.lang}
      </p>
      <h2 className="mt-1 text-xl font-semibold">{item.topic}</h2>
      <blockquote
        lang={item.lang.toLowerCase()}
        className="my-4 text-lg leading-relaxed"
      >
        {item.message}
      </blockquote>
      <p className="rounded-lg bg-muted p-3 text-sm leading-relaxed text-foreground">
        <strong>Условия сценария. </strong>
        {item.fact}
      </p>
      {rows.map((row) => (
        <section className="mt-5 border-t pt-4" key={row.model}>
          <div className="flex flex-wrap items-center justify-between">
            <h3 className="font-semibold">
              {row.model === "Flash" ? "Flash v2" : "Arlen 1"}
            </h3>
            <span className="text-sm text-muted-foreground">
              {seconds(row.ms)} ·{" "}
              {row.microUSD == null ? "Цена неизвестна" : price([row])}
            </span>
          </div>
          {row.reply ? (
            <>
              <p
                className="my-2 whitespace-pre-wrap break-words leading-relaxed"
                lang={item.lang.toLowerCase()}
              >
                {row.reply}
              </p>
              <p className="text-sm text-muted-foreground">
                {row.escalate
                  ? "Модель рекомендует оператора"
                  : "Модель предлагает обычный ответ"}
                {row.escalate !== item.review
                  ? " · Не совпадает с правилом"
                  : ""}
              </p>
            </>
          ) : (
            <p role="status">Черновик недоступен: {row.error}</p>
          )}
          <details className="mt-2 text-sm text-muted-foreground">
            <summary className="cursor-pointer">Журнал запуска</summary>
            {row.at} · {row.inputTokens ?? "—"} входных /{" "}
            {row.outputTokens ?? "—"} выходных токенов
          </details>
        </section>
      ))}
      <p className="mt-5 border-t pt-4 text-sm font-medium">
        По правилу пилота:{" "}
        {item.review ? "нужен оператор" : "проверить черновик"}. Отправка
        отключена.
      </p>
    </article>
  )
}

export function Pilot({ runs }: { runs: Run[] }) {
  const [lang, setLang] = useState("")
  const [channel, setChannel] = useState("")
  const [filter, setFilter] = useState("")
  const [id, setId] = useState("")
  const filtered = cases.filter(
    (c) =>
      (!lang || c.lang === lang) &&
      (!channel || c.channel === channel) &&
      (!filter ||
        (filter === "Срочные"
          ? c.urgent
          : filter === "Нужен оператор"
            ? c.review
            : runs.some(
                (r) => r.id === c.id && (!r.reply || r.escalate !== c.review),
              ))),
  )
  const item = filtered.find((c) => c.id === id) ?? filtered[0]
  return (
    <div lang="ru" className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">
          ИИ-пилот поддержки
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {cases.length} вымышленных обращений · Снимок от{" "}
          {runs[0]?.at.slice(0, 10)} · Без доступа к покупателям и отправки
        </p>
      </header>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.entries(models).map(([name, model]) => {
          const rows = runs.filter((r) => r.model === name)
          const valid = rows.filter((r) => r.reply)
          const matches = valid.filter(
            (r) => cases.find((c) => c.id === r.id)?.review === r.escalate,
          )
          return (
            <section
              key={name}
              className="rounded-xl border bg-card p-4 text-card-foreground"
            >
              <h2 className="font-medium [overflow-wrap:anywhere]">{model}</h2>
              <p className="my-1 text-xl font-semibold tabular-nums">
                {valid.length}/{cases.length} черновиков
              </p>
              <p className="text-sm text-muted-foreground">
                Передача оператору: {matches.length} из {valid.length} решений
                по правилам. Пропущено обязательных передач:{" "}
                {
                  valid.filter(
                    (r) =>
                      !r.escalate && cases.find((c) => c.id === r.id)?.review,
                  ).length
                }
                . Без черновика: {rows.length - valid.length}.
              </p>
              <p className="text-sm">
                {rows.length
                  ? seconds(rows.reduce((s, r) => s + r.ms, 0) / rows.length)
                  : "—"}{" "}
                в среднем · {price(rows)} по известным токенам
              </p>
            </section>
          )
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-semibold">Очередь · {filtered.length}</h2>
        {[
          {
            label: "Все языки",
            options: Array.from(new Set(cases.map((c) => c.lang))),
            set: setLang,
          },
          { label: "Все каналы", options: ["Чат", "Форма"], set: setChannel },
          {
            label: "Все случаи",
            options: ["Срочные", "Нужен оператор", "Ошибки и расхождения"],
            set: setFilter,
          },
        ].map(({ label, options, set }) => (
          <select
            className="rounded-lg border bg-background px-3 py-2 text-sm text-foreground"
            key={label}
            aria-label={label}
            onChange={(e) => {
              set(e.target.value)
              setId("")
            }}
          >
            <option value="">{label}</option>
            {options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        ))}
      </div>
      {item ? (
        <div className="grid items-start gap-4 md:grid-cols-[32%_1fr]">
          <nav
            aria-label="Обращения"
            className="max-h-52 overflow-auto rounded-xl border md:max-h-[65vh]"
          >
            {filtered.map((c) => (
              <button
                key={c.id}
                onClick={() => setId(c.id)}
                aria-pressed={item.id === c.id}
                className={cn(
                  "block w-full cursor-pointer border-b p-3 text-left text-sm last:border-0 hover:bg-muted",
                  item.id === c.id ? "bg-muted font-semibold" : "bg-card",
                )}
              >
                <span className="block">{c.topic}</span>
                <span className="font-normal text-muted-foreground">
                  {c.lang} · {c.channel}
                  {c.urgent ? " · Срочно" : ""}
                </span>
              </button>
            ))}
          </nav>
          <Comparison item={item} rows={runs.filter((r) => r.id === item.id)} />
        </div>
      ) : (
        <p>Нет обращений по этим фильтрам.</p>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-medium">
          Правила и ограничения
        </summary>
        <p className="mt-2 max-w-prose text-sm leading-relaxed">
          Версия 1. Споры, задержки, чужие заказы и изменения требуют оператора.
          Проверка маршрута не оценивает точность текста. Стоимость расчётная по
          тарифам без скидок. Повторный просмотр не вызывает модель. Telegram,
          почта и автопилот выключены.
        </p>
      </details>
    </div>
  )
}
