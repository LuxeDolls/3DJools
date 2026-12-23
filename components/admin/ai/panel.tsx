"use client"

import { useState } from "react"
import { usePathname } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetTrigger,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"
import { cases } from "@/lib/ai/cases"

export function PilotPanel() {
  const path = usePathname()
  const [open, setOpen] = useState(false)
  const [context, setContext] = useState(true)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button size="sm" variant="outline" />}>
        ИИ-пилот
      </SheetTrigger>
      <SheetContent className="max-sm:data-[side=right]:w-full" lang="ru">
        <SheetHeader>
          <SheetTitle>Пилот поддержки</SheetTitle>
          <SheetDescription>
            Только тестовые обращения. Данные страницы не передаются модели.
          </SheetDescription>
        </SheetHeader>
        <div className="px-5">
          {context && (
            <Button variant="outline" onClick={() => setContext(false)}>
              Раздел: {path?.split("/")[2] || "Обзор"} ×
            </Button>
          )}
          <h3 className="mt-6 font-semibold">Что требует проверки?</h3>
          <p className="my-3">
            Срочных: {cases.filter((c) => c.urgent).length}. Требуют оператора:{" "}
            {cases.filter((c) => c.review).length}.
          </p>
          <Link
            className="font-medium underline underline-offset-4"
            href="/admin/ai"
            onClick={() => setOpen(false)}
          >
            Сравнить черновики
          </Link>
        </div>
      </SheetContent>
    </Sheet>
  )
}
