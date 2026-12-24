"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { CheckCircle2, Clock, ExternalLink, Info, ShieldCheck, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { Locale } from "@/lib/i18n/config"
import { getPaymentLinkCopy } from "@/lib/i18n/payment-link"
import type { PaymentLinkStatus } from "@/lib/db/schema"
import { submitPaymentLinkPaidAction } from "@/lib/actions/payment-links"

export function PaymentLinkCard({
  orderNumber,
  locale,
  status,
  trackingUrl,
  paymentInstructions,
}: {
  orderNumber: string
  locale: Locale
  status: PaymentLinkStatus
  trackingUrl: string | null
  paymentInstructions: string | null
}) {
  const copy = getPaymentLinkCopy(locale)
  const router = useRouter()
  const [note, setNote] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [isPending, startTransition] = useTransition()

  const effectiveStatus: PaymentLinkStatus = submitted ? "awaiting_verification" : status

  function handleReportPaid() {
    setError(null)
    startTransition(async () => {
      const res = await submitPaymentLinkPaidAction(orderNumber, note.trim() || undefined)
      if (!res.ok) {
        setError(copy.reportError)
        return
      }
      setSubmitted(true)
      router.refresh()
    })
  }

  if (effectiveStatus === "paid") {
    return (
      <div className="mt-6 rounded-lg border border-primary/30 bg-primary/5 p-5 text-sm text-foreground">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <p className="font-semibold">{copy.paidTitle}</p>
            <p className="mt-1 leading-relaxed text-muted-foreground">{copy.paidBody}</p>
          </div>
        </div>
      </div>
    )
  }

  if (effectiveStatus === "cancelled" || effectiveStatus === "expired") {
    return (
      <div className="mt-6 rounded-lg border border-destructive/30 bg-destructive/5 p-5 text-sm text-foreground">
        <div className="flex items-start gap-3">
          <XCircle className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="font-semibold">{copy.cancelledTitle}</p>
            <p className="mt-1 leading-relaxed text-muted-foreground">{copy.cancelledBody}</p>
          </div>
        </div>
      </div>
    )
  }

  if (effectiveStatus === "awaiting_verification") {
    return (
      <div className="mt-6 rounded-lg border border-primary/30 bg-secondary/40 p-5 text-sm text-foreground">
        <div className="flex items-start gap-3">
          <Clock className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <div>
            <p className="font-semibold">{copy.verifyingTitle}</p>
            <p className="mt-1 leading-relaxed text-muted-foreground">{copy.verifyingBody}</p>
          </div>
        </div>
      </div>
    )
  }

  if (effectiveStatus === "details_sent") {
    return (
      <div className="mt-6 rounded-lg border border-primary/40 bg-secondary/30 p-5 text-sm text-foreground">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="font-heading text-base font-semibold">{copy.readyTitle}</p>
            <p className="mt-1 leading-relaxed text-muted-foreground">{copy.readyBody}</p>

            {trackingUrl ? (
              <div className="mt-4">
                <Button
                  size="lg"
                  render={
                    <a href={trackingUrl} target="_blank" rel="noopener noreferrer">
                      {copy.payButton}
                      <ExternalLink className="ml-2 size-4" aria-hidden="true" />
                    </a>
                  }
                />
              </div>
            ) : null}

            {paymentInstructions ? (
              <div className="mt-4 rounded-md border border-border bg-background p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {copy.instructionsLabel}
                </p>
                <p className="mt-1 whitespace-pre-line leading-relaxed text-foreground">
                  {paymentInstructions}
                </p>
              </div>
            ) : null}

            <div className="mt-4 rounded-md border border-border bg-background p-3.5">
              <div className="flex items-center gap-2 font-medium text-foreground">
                <Info className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{copy.guidanceTitle}</span>
              </div>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-muted-foreground">
                {copy.guidancePoints.map((pt, idx) => (
                  <li key={idx}>{pt}</li>
                ))}
              </ul>
            </div>

            <div className="mt-5 border-t border-border pt-4">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <Input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={400}
                  placeholder={copy.reportNotePlaceholder}
                  className="flex-1 bg-background"
                  aria-label={copy.reportNotePlaceholder}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleReportPaid}
                  disabled={isPending}
                  className="shrink-0"
                >
                  {isPending ? copy.reportSubmitting : copy.reportButton}
                </Button>
              </div>
              {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
            </div>
          </div>
        </div>
      </div>
    )
  }

  // pending_details (waiting for operator to generate & reply with link — "I have paid" is hidden)
  return (
    <div className="mt-6 rounded-lg border border-border bg-secondary/40 p-5 text-sm text-foreground">
      <div className="flex items-start gap-3">
        <Clock className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <p className="font-semibold">{copy.pendingTitle}</p>
          <p className="mt-1 leading-relaxed text-muted-foreground">{copy.pendingBody}</p>
        </div>
      </div>
    </div>
  )
}
