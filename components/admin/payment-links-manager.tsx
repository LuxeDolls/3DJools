"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  Wrench,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { PaymentLinkHistoryEvent, PaymentLinkStatus } from "@/lib/db/schema"
import {
  adminSavePaymentLinkNotesAction,
  adminSendPaymentLinkAction,
  adminTestPaymentLinkBotAction,
  adminTogglePaymentLinkEnabledAction,
  adminUpdatePaymentLinkStatusAction,
} from "@/lib/actions/payment-links"

export type AdminPaymentLinkItem = {
  id: string
  orderId: string
  orderNumber: string
  lang: string
  customerName: string
  customerEmail: string
  customerPhone: string | null
  amountCents: number
  currency: string
  status: PaymentLinkStatus
  paymentLinkUrl: string | null
  paymentInstructions: string | null
  adminNotes: string | null
  customerNote: string | null
  detailsSentAt: string | null
  detailsSentCount: number
  customerReportedPaidAt: string | null
  paidAt: string | null
  createdAt: string
  history: PaymentLinkHistoryEvent[]
  order: {
    status: string
    shippingAddress: string
    items: Array<{
      id: string
      productName: string
      brandName: string | null
      quantity: number
      lineTotalCents: number
    }>
  } | null
}

type BotStatusSummary = {
  hasToken: boolean
  chatCount: number
  operatorCount: number
  hasWebhookSecret: boolean
  hasOpenSecret: boolean
  webhookUrl: string
}

const STATUS_BADGE: Record<PaymentLinkStatus, string> = {
  pending_details: "bg-secondary text-secondary-foreground",
  details_sent: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  awaiting_verification: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  paid: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  cancelled: "bg-destructive/15 text-destructive",
  expired: "bg-muted text-muted-foreground",
}

function eur(cents: number): string {
  return `€${(cents / 100).toFixed(2)}`
}

export function PaymentLinksManager({
  initialEnabled,
  initialRows,
  botStatus,
}: {
  initialEnabled: boolean
  initialRows: AdminPaymentLinkItem[]
  botStatus: BotStatusSummary
}) {
  const router = useRouter()
  const [enabled, setEnabled] = useState(initialEnabled)
  const [query, setQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [selectedId, setSelectedId] = useState<string | null>(initialRows[0]?.id ?? null)
  const [testOutput, setTestOutput] = useState<{
    ok: boolean
    webhookRegistered: boolean
    webhookError?: string
    configWarnings: string[]
    deliveries: Array<{ chatId: string; ok: boolean; error?: string }>
  } | null>(null)
  const [isPending, startTransition] = useTransition()

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return initialRows.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) return false
      if (!q) return true
      return (
        row.orderNumber.toLowerCase().includes(q) ||
        row.customerEmail.toLowerCase().includes(q) ||
        row.customerName.toLowerCase().includes(q) ||
        row.id.toLowerCase().includes(q) ||
        (row.paymentLinkUrl?.toLowerCase().includes(q) ?? false)
      )
    })
  }, [initialRows, query, statusFilter])

  const selected = useMemo(
    () => initialRows.find((r) => r.id === selectedId) ?? filtered[0] ?? null,
    [initialRows, filtered, selectedId],
  )

  function handleToggleCheckout() {
    const next = !enabled
    startTransition(async () => {
      const res = await adminTogglePaymentLinkEnabledAction(next)
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      setEnabled(next)
      toast.success(next ? "Payment Link enabled in checkout" : "Payment Link disabled in checkout")
      router.refresh()
    })
  }

  function handleTestBot() {
    startTransition(async () => {
      const res = await adminTestPaymentLinkBotAction()
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      setTestOutput(res.result)
      if (res.result.ok) {
        toast.success("Webhook registered & test message delivered")
      } else {
        toast.error("Bot test completed with warnings/errors — see details")
      }
    })
  }

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-heading text-xl font-bold text-foreground">Payment Link Requests</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manual Stripe Payment Links routed via Telegram bot &amp; Admin fallback. Orders stay{" "}
            <code className="font-mono text-xs">pending</code> until verified.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={enabled ? "default" : "outline"}
            size="sm"
            onClick={handleToggleCheckout}
            disabled={isPending}
          >
            <Link2 className="mr-1.5 size-4" />
            {enabled ? "Checkout: Enabled" : "Checkout: Disabled"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleTestBot}
            disabled={isPending}
          >
            <Wrench className="mr-1.5 size-4" />
            Test Bot &amp; Register Webhook
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => router.refresh()}>
            <RefreshCw className="size-4" />
          </Button>
        </div>
      </div>

      {/* Bot Config Summary */}
      <div className="grid gap-3 rounded-lg border border-border bg-secondary/30 p-4 text-xs sm:grid-cols-5">
        <div>
          <span className="text-muted-foreground">Bot Token</span>
          <p className="mt-0.5 font-medium text-foreground">
            {botStatus.hasToken ? "Configured" : "Missing"}
          </p>
        </div>
        <div>
          <span className="text-muted-foreground">Target Chats</span>
          <p className="mt-0.5 font-medium text-foreground">{botStatus.chatCount} chat(s)</p>
        </div>
        <div>
          <span className="text-muted-foreground">Operator Allowlist</span>
          <p className="mt-0.5 font-medium text-foreground">
            {botStatus.operatorCount > 0 ? `${botStatus.operatorCount} user(s)` : "Empty (locked)"}
          </p>
        </div>
        <div>
          <span className="text-muted-foreground">Webhook Secret</span>
          <p className="mt-0.5 font-medium text-foreground">
            {botStatus.hasWebhookSecret ? "Ready" : "Missing"}
          </p>
        </div>
        <div>
          <span className="text-muted-foreground">Open Signing Secret</span>
          <p className="mt-0.5 font-medium text-foreground">
            {botStatus.hasOpenSecret ? "Ready" : "Missing"}
          </p>
        </div>
      </div>

      {testOutput && (
        <div className="rounded-lg border border-border bg-card p-4 text-sm">
          <p className="font-semibold text-foreground">
            Bot test result — Webhook: {testOutput.webhookRegistered ? "Registered" : `Failed (${testOutput.webhookError})`}
          </p>
          {testOutput.configWarnings.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-destructive">
              {testOutput.configWarnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          )}
          {testOutput.deliveries.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs">
              {testOutput.deliveries.map((d) => (
                <li key={d.chatId} className={d.ok ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}>
                  Chat <code className="font-mono">{d.chatId}</code>: {d.ok ? "Delivered" : d.error}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by order number, email, request ID, or URL..."
            className="pl-9"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground"
          aria-label="Filter by status"
        >
          <option value="all">All statuses ({initialRows.length})</option>
          <option value="pending_details">pending_details</option>
          <option value="details_sent">details_sent</option>
          <option value="awaiting_verification">awaiting_verification</option>
          <option value="paid">paid</option>
          <option value="cancelled">cancelled</option>
        </select>
      </div>

      {/* Main Split View */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-5">
          {filtered.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
              No payment link requests match the current filter.
            </div>
          ) : (
            filtered.map((row) => {
              const active = selected?.id === row.id
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => setSelectedId(row.id)}
                  className={`w-full rounded-lg border p-3.5 text-left transition-colors ${
                    active ? "border-primary bg-primary/5" : "border-border bg-card hover:bg-secondary/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold text-foreground">
                      {row.orderNumber}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGE[row.status]}`}
                    >
                      {row.status}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                    <span className="truncate">{row.customerEmail}</span>
                    <span className="shrink-0 font-semibold text-foreground">
                      {eur(row.amountCents)}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="font-mono">{row.id}</span>
                    <span>{new Date(row.createdAt).toLocaleString()}</span>
                  </div>
                </button>
              )
            })
          )}
        </div>

        <div className="lg:col-span-7">
          {selected ? (
            <RequestDetailCard key={selected.id} item={selected} onUpdated={() => router.refresh()} />
          ) : (
            <div className="rounded-lg border border-dashed border-border p-12 text-center text-sm text-muted-foreground">
              Select a request to inspect details, send a payment link, or verify payment.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function RequestDetailCard({
  item,
  onUpdated,
}: {
  item: AdminPaymentLinkItem
  onUpdated: () => void
}) {
  const [url, setUrl] = useState(item.paymentLinkUrl ?? "")
  const [instructions, setInstructions] = useState(item.paymentInstructions ?? "")
  const [adminNotes, setAdminNotes] = useState(item.adminNotes ?? "")
  const [syncOrder, setSyncOrder] = useState(true)
  const [isPending, startTransition] = useTransition()

  function handleSendLink() {
    if (!url.trim()) {
      toast.error("Enter an HTTPS payment link URL first")
      return
    }
    startTransition(async () => {
      const res = await adminSendPaymentLinkAction({
        requestId: item.id,
        paymentLinkUrl: url.trim(),
        paymentInstructions: instructions,
        adminNotes,
        forceResend: true,
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success(
        res.emailSent
          ? "Payment link saved and emailed to customer"
          : `Link saved, but email failed: ${res.emailError || "check SMTP"}`,
      )
      onUpdated()
    })
  }

  function handleSaveNotes() {
    startTransition(async () => {
      const res = await adminSavePaymentLinkNotesAction(item.id, adminNotes)
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success("Internal admin notes saved (order status unchanged)")
      onUpdated()
    })
  }

  function handleStatusChange(nextStatus: PaymentLinkStatus) {
    if (nextStatus === "paid") {
      const confirmed = window.confirm(
        `Confirm payment for ${item.orderNumber} (${eur(item.amountCents)})?\n\nVerify in Stripe first that the payment succeeded for the exact EUR amount. Sync order status = ${syncOrder ? "YES (marks order paid & emails customer)" : "NO"}.`,
      )
      if (!confirmed) return
    }
    startTransition(async () => {
      const res = await adminUpdatePaymentLinkStatusAction({
        requestId: item.id,
        status: nextStatus,
        syncOrderStatus: syncOrder,
        adminNotes,
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success(`Status updated to ${nextStatus}`)
      onUpdated()
    })
  }

  return (
    <div className="space-y-5 rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-mono text-lg font-bold text-foreground">{item.orderNumber}</h2>
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE[item.status]}`}>
              {item.status}
            </span>
          </div>
          <p className="mt-1 font-mono text-xs text-muted-foreground">
            plreq:{item.id} · lang: {item.lang.toUpperCase()} · Order status:{" "}
            <strong>{item.order?.status ?? "unknown"}</strong>
          </p>
        </div>
        <div className="text-right">
          <p className="font-heading text-xl font-bold text-foreground">{eur(item.amountCents)}</p>
          <a
            href={`/${item.lang}/order/${item.orderNumber}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
          >
            Customer order page <ExternalLink className="size-3" />
          </a>
        </div>
      </div>

      {/* Customer & Items */}
      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Customer</p>
          <p className="mt-1 font-medium text-foreground">{item.customerName || "—"}</p>
          <p className="text-muted-foreground">{item.customerEmail}</p>
          {item.customerPhone && <p className="text-muted-foreground">{item.customerPhone}</p>}
          {item.order?.shippingAddress && (
            <p className="mt-1 text-xs text-muted-foreground">{item.order.shippingAddress}</p>
          )}
          {item.customerNote && (
            <div className="mt-2 rounded bg-secondary/50 p-2 text-xs">
              <span className="font-semibold">Customer note:</span> {item.customerNote}
            </div>
          )}
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Items</p>
          <ul className="mt-1 space-y-1 text-xs">
            {(item.order?.items ?? []).map((it) => (
              <li key={it.id} className="flex justify-between gap-2">
                <span className="text-foreground">
                  {it.quantity} × {it.productName}
                </span>
                <span className="shrink-0 font-medium tabular-nums">{eur(it.lineTotalCents)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Manual Send / Resend Link */}
      <div className="space-y-3 rounded-md border border-border bg-secondary/20 p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-foreground">
          Send / Update Stripe Payment Link (same server method as Telegram bot)
        </p>
        <div className="space-y-1.5">
          <Label htmlFor={`url-${item.id}`}>HTTPS Payment Link URL</Label>
          <Input
            id={`url-${item.id}`}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://buy.stripe.com/..."
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`instr-${item.id}`}>Customer payment instructions (optional)</Label>
          <Textarea
            id={`instr-${item.id}`}
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            rows={2}
            placeholder="Optional note shown in email, PDF, and order page..."
          />
        </div>
        <Button type="button" size="sm" onClick={handleSendLink} disabled={isPending}>
          <Send className="mr-1.5 size-4" />
          {item.detailsSentCount > 0
            ? `Resend link (sent ${item.detailsSentCount}×)`
            : "Save & Send Link to Customer"}
        </Button>
      </div>

      {/* Internal Admin Notes (isolated from status changes) */}
      <div className="space-y-2">
        <Label htmlFor={`notes-${item.id}`}>Internal admin notes (never sent to customer)</Label>
        <Textarea
          id={`notes-${item.id}`}
          value={adminNotes}
          onChange={(e) => setAdminNotes(e.target.value)}
          rows={2}
          placeholder="Stripe charge ID, verification details..."
        />
        <Button type="button" variant="outline" size="sm" onClick={handleSaveNotes} disabled={isPending}>
          Save internal notes only
        </Button>
      </div>

      {/* Explicit Status Actions */}
      <div className="space-y-3 rounded-md border border-border p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-foreground">
            Verification &amp; Status Actions
          </p>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={syncOrder}
              onChange={(e) => setSyncOrder(e.target.checked)}
              className="size-4 accent-primary"
            />
            Sync order status (paid / cancelled)
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => handleStatusChange("paid")}
            disabled={isPending || item.status === "paid"}
          >
            <CheckCircle2 className="mr-1.5 size-4" />
            Confirm Paid
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => handleStatusChange("cancelled")}
            disabled={isPending || item.status === "cancelled" || item.status === "paid"}
          >
            <ShieldAlert className="mr-1.5 size-4" />
            Cancel Request
          </Button>
        </div>
      </div>

      {/* Event History */}
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Event History ({item.history.length})
        </p>
        <ul className="mt-2 space-y-1.5 text-xs">
          {item.history.map((ev, idx) => (
            <li key={idx} className="flex justify-between gap-3 rounded bg-secondary/30 px-2.5 py-1.5">
              <span>
                <strong className="font-mono">{ev.type}</strong>
                {ev.telegramStage ? (
                  <span className="ml-1.5 rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] text-primary">
                    tg:{ev.telegramStage}
                  </span>
                ) : null}{" "}
                — {ev.summary}
              </span>
              <span className="shrink-0 text-muted-foreground">
                {new Date(ev.at).toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
