import { headers } from "next/headers"
import Image from "next/image"
import Link from "next/link"
import { CheckCircle2, Clock, PackageX, Truck } from "lucide-react"
import { isLocale, type Locale } from "@/lib/i18n/config"
import { getDictionary } from "@/lib/i18n/get-dictionary"
import { localizedPath } from "@/lib/i18n/paths"
import { getOrderByOrderNumber, mergeOrderNotes } from "@/lib/orders/queries"
import {
  blockIpAddress,
  checkCustomerBlock,
  extractClientRequestMeta,
} from "@/lib/security/blocked-customers"
import { getShipmentEvents } from "@/lib/shipping/events"
import { trackingPageCopy } from "@/lib/shipping/tracking"
import { ShipmentTimeline } from "@/components/orders/shipment-timeline"
import { formatPrice } from "@/lib/format"
import { Breadcrumb } from "@/components/breadcrumb"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { OrderStatusBadge } from "@/components/orders/order-status-badge"
import { OrderPaymentInstructions } from "@/components/checkout/order-payment-instructions"
import { CardPayButton } from "@/components/checkout/card-pay-button"
import { PaypalPayButton } from "@/components/checkout/paypal-pay-button"
import { ChangePaymentMethod } from "@/components/checkout/change-payment-method"
import { isPaypalCheckoutEnabled } from "@/lib/payments/paypal-availability"
import { OPEN_BANKING_CHECKOUT_ENABLED, ZENTHORYX_CARD_CHECKOUT_ENABLED } from "@/lib/payments/cardholder"
import { isBankTransferCheckoutEnabled } from "@/lib/payments/bank-transfer"
import {
  NGENIUS_CHECKOUT_ENABLED,
  ngeniusConfigured,
  syncNgeniusOrderStatus,
} from "@/lib/payments/ngenius"
import { getNgeniusCopy } from "@/lib/i18n/ngenius"
import {
  CSS_CAPITAL_CHECKOUT_ENABLED,
  cssCapitalConfigured,
  syncCssCapitalOrderStatus,
} from "@/lib/payments/css-capital"
import { getCssCapitalCopy } from "@/lib/i18n/css-capital"
import {
  ONIPAY_CHECKOUT_ENABLED,
  onipayConfigured,
  syncOnipayOrderStatus,
} from "@/lib/payments/onipay"
import { getOnipayCopy } from "@/lib/i18n/onipay"
import {
  WHOP_CHECKOUT_ENABLED,
  whopConfigured,
  syncWhopOrderStatus,
} from "@/lib/payments/whop"
import { getWhopCopy } from "@/lib/i18n/whop"
import {
  REDSYS_CHECKOUT_ENABLED,
  redsysConfigured,
} from "@/lib/payments/redsys"
import { getRedsysCopy } from "@/lib/i18n/redsys"
import { getPaymentLinkCopy } from "@/lib/i18n/payment-link"
import {
  buildPaymentLinkTrackingUrl,
  getPaymentLinkRequestByOrderId,
} from "@/lib/payments/payment-link"
import { PaymentLinkCard } from "@/components/checkout/payment-link-card"
import { CHECKOUT_MAINTENANCE_MODE, getCheckoutMaintenanceCopy } from "@/lib/payments/maintenance"
import { syncTrapayOrderStatus } from "@/lib/payments/trapay-webhook"
import { ClearCart } from "@/components/checkout/clear-cart"
import { parseOrderNotes } from "@/lib/orders/notes"
import type { OrderStatus, PaymentMethod } from "@/lib/db/schema"

const DECLINED_CARD_STATUSES = new Set([
  "canceled",
  "cancelled",
  "declined",
  "failed",
  "timeout",
  "expired",
  "blocked",
  "rejected",
  "error",
])

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  const locale: Locale = isLocale(lang) ? lang : "en"
  const dict = await getDictionary(locale)
  return { title: dict.orderConfirmation.thankYou, robots: { index: false, follow: false } }
}

export default async function OrderConfirmationPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string; orderNumber: string }>
  searchParams: Promise<{ paypal?: string; card?: string }>
}) {
  const { lang, orderNumber } = await params
  const { paypal, card } = await searchParams
  const locale: Locale = isLocale(lang) ? lang : "en"
  const dict = await getDictionary(locale)
  const decodedOrderNumber = decodeURIComponent(orderNumber)
  let order = await getOrderByOrderNumber(decodedOrderNumber)

  if (!order) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <div className="flex flex-col items-center gap-4 rounded-lg border border-dashed border-border py-20 text-center">
          <PackageX className="size-10 text-muted-foreground" />
          <div>
            <p className="font-heading text-lg font-semibold text-foreground">{dict.orderConfirmation.notFound}</p>
            <p className="mt-1 text-sm text-muted-foreground">{dict.orderConfirmation.notFoundText}</p>
          </div>
          <Button render={<Link href={localizedPath(locale, "/catalog")}>{dict.orderConfirmation.continueShopping}</Link>} />
        </div>
      </div>
    )
  }

  if (
    (order.paymentMethod === "open_banking" || order.paymentMethod === "card") &&
    (order.status === "awaiting_payment" || order.status === "reviewing_payment")
  ) {
    const initialNotes = parseOrderNotes(order.notes)
    if (order.paymentMethod === "open_banking" || initialNotes.trapay_payment_ids) {
      order = await syncTrapayOrderStatus(order)
    }
  }
  if (
    order.paymentMethod === "ngenius" &&
    (order.status === "awaiting_payment" || order.status === "reviewing_payment")
  ) {
    order = await syncNgeniusOrderStatus(order)
  }
  if (
    order.paymentMethod === "css_capital" &&
    (order.status === "awaiting_payment" || order.status === "reviewing_payment")
  ) {
    order = await syncCssCapitalOrderStatus(order)
  }
  if (
    order.paymentMethod === "onipay" &&
    (order.status === "awaiting_payment" || order.status === "reviewing_payment")
  ) {
    order = await syncOnipayOrderStatus(order)
  }
  if (
    order.paymentMethod === "whop" &&
    (order.status === "awaiting_payment" || order.status === "reviewing_payment")
  ) {
    order = await syncWhopOrderStatus(order)
  }

  const status = order.status as OrderStatus
  const shipmentEvents = await getShipmentEvents(order.id)
  const trackingCopy = trackingPageCopy(locale)
  const notes = parseOrderNotes(order.notes)
  const clientMeta = extractClientRequestMeta(await headers())
  if (clientMeta.ip && !notes.client_ip) {
    notes.client_ip = clientMeta.ip
    if (clientMeta.ipCountry) notes.client_ip_country = clientMeta.ipCountry
    await mergeOrderNotes(order.id, {
      client_ip: clientMeta.ip,
      client_ip_country: clientMeta.ipCountry ?? undefined,
    }).catch(() => undefined)
  }
  if (clientMeta.ip) {
    const blockCheck = await checkCustomerBlock({
      email: order.email,
      ip: clientMeta.ip,
      fullName: order.shippingName,
      address: order.shippingAddress1,
      city: order.shippingCity,
      postalCode: order.shippingPostalCode,
      country: order.shippingCountry,
      orderNumber: order.orderNumber,
    }).catch(() => ({ blocked: false }))
    if (notes.blocked_reason || blockCheck.blocked) {
      await blockIpAddress(clientMeta.ip, {
        reason: notes.blocked_reason || "Visited blocked order page",
        orderNumber: order.orderNumber,
        email: order.email,
      }).catch(() => undefined)
    }
  }
  const memberFromNotes = Number(notes.member_discount_cents || 0)
  const personalDiscountCents = Number(notes.personal_discount_cents || 0)
  const discountGap = order.subtotalCents + order.shippingCents - order.totalCents
  const memberDiscountCents = memberFromNotes > 0 ? memberFromNotes : personalDiscountCents > 0 ? 0 : discountGap
  const ngeniusCopy = getNgeniusCopy(locale)
  const ngeniusAvailable = !CHECKOUT_MAINTENANCE_MODE && NGENIUS_CHECKOUT_ENABLED && ngeniusConfigured()
  const cssCapitalCopy = getCssCapitalCopy(locale)
  const cssCapitalAvailable = !CHECKOUT_MAINTENANCE_MODE && CSS_CAPITAL_CHECKOUT_ENABLED && cssCapitalConfigured()
  const onipayCopy = getOnipayCopy(locale)
  const onipayAvailable = !CHECKOUT_MAINTENANCE_MODE && ONIPAY_CHECKOUT_ENABLED && onipayConfigured()
  const whopCopy = getWhopCopy(locale)
  const whopAvailable = !CHECKOUT_MAINTENANCE_MODE && WHOP_CHECKOUT_ENABLED && whopConfigured()
  const redsysCopy = getRedsysCopy(locale)
  const redsysAvailable = !CHECKOUT_MAINTENANCE_MODE && REDSYS_CHECKOUT_ENABLED && redsysConfigured()
  const paymentLinkCopy = getPaymentLinkCopy(locale)
  const paymentLinkRequest =
    order.paymentMethod === "payment_link" ? await getPaymentLinkRequestByOrderId(order.id) : null
  const paymentLinkTrackingUrl =
    paymentLinkRequest?.paymentLinkUrl ? buildPaymentLinkTrackingUrl(paymentLinkRequest.id) : null
  const maintenanceCopy = getCheckoutMaintenanceCopy(locale)
  const paymentLabels: Record<string, string> = {
    card: dict.checkout.payCard,
    redsys: redsysCopy.methodTitle,
    ngenius: ngeniusCopy.methodTitle,
    css_capital: cssCapitalCopy.methodTitle,
    onipay: onipayCopy.methodTitle,
    whop: whopCopy.methodTitle,
    open_banking: dict.checkout.payOpenBanking,
    payment_link:
      status === "paid" || paymentLinkRequest?.status === "paid"
        ? paymentLinkCopy.confirmedMethodLabel
        : paymentLinkCopy.methodTitle,
    paypal: dict.checkout.payPaypal,
    bank_transfer: dict.checkout.paySepa,
    crypto: dict.checkout.payCrypto,
    installments: dict.checkout.payInstallments,
  }
  const awaitingOfflinePayment =
    (order.paymentMethod === "bank_transfer" || order.paymentMethod === "crypto") && status === "awaiting_payment"
  const cryptoCoin = notes.crypto_coin

  const canSwitchPayment = !CHECKOUT_MAINTENANCE_MODE && (status === "awaiting_payment" || status === "reviewing_payment")
  const rawSwitchOptions: Array<{ method: PaymentMethod; label: string } | false> = [
    redsysAvailable && { method: "redsys", label: redsysCopy.methodTitle },
    whopAvailable && { method: "whop", label: whopCopy.methodTitle },
    onipayAvailable && { method: "onipay", label: onipayCopy.methodTitle },
    cssCapitalAvailable && { method: "css_capital", label: cssCapitalCopy.methodTitle },
    ZENTHORYX_CARD_CHECKOUT_ENABLED && { method: "card", label: dict.checkout.payCard },
    NGENIUS_CHECKOUT_ENABLED && ngeniusConfigured() && { method: "ngenius", label: ngeniusCopy.methodTitle },
    OPEN_BANKING_CHECKOUT_ENABLED && { method: "open_banking", label: dict.checkout.payOpenBanking },
    isPaypalCheckoutEnabled() && { method: "paypal", label: dict.checkout.payPaypal },
    isBankTransferCheckoutEnabled(order.email) && { method: "bank_transfer", label: dict.checkout.paySepa },
  ]
  const switchOptions = canSwitchPayment
    ? rawSwitchOptions.filter(
        (option): option is { method: PaymentMethod; label: string } =>
          option !== false && option.method !== order.paymentMethod,
      )
    : []

  const lastCardStatus = notes.aviagram_last_status ?? notes.trapay_last_status
  const cardDeclinedReason = notes.aviagram_declined_reason ?? notes.trapay_declined_reason
  const cardDeclined =
    card === "cancelled" ||
    card === "failed" ||
    (lastCardStatus ? DECLINED_CARD_STATUSES.has(lastCardStatus.toLowerCase()) : false)

  const lastBankStatus = notes.trapay_last_status
  const bankDeclinedReason = notes.trapay_declined_reason
  const bankDeclined =
    card === "cancelled" ||
    card === "failed" ||
    (lastBankStatus ? DECLINED_CARD_STATUSES.has(lastBankStatus.toLowerCase()) : false)

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <ClearCart />
      <Breadcrumb
        locale={locale}
        items={[{ label: dict.common.home, href: "/" }, { label: dict.orderConfirmation.orderNumber }]}
      />

      {/* Success header */}
      <div className="mt-6 flex flex-col items-center gap-3 text-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-primary/10">
          <CheckCircle2 className="size-8 text-primary" />
        </span>
        <h1 className="text-balance font-heading text-3xl font-bold tracking-tight text-foreground">
          {dict.orderConfirmation.thankYou}
        </h1>
        <p className="max-w-md text-pretty text-sm text-muted-foreground">{dict.orderConfirmation.received}</p>
        <div className="mt-1 flex items-center gap-3">
          <span className="font-mono text-sm font-semibold text-foreground">{order.orderNumber}</span>
          <OrderStatusBadge status={status} label={dict.auth.orderStatus[status]} />
        </div>
      </div>

      <div className="mt-8 rounded-lg border border-border bg-card p-5 sm:p-6">
        {/* Items */}
        <h2 className="font-heading text-sm font-semibold uppercase tracking-wide text-muted-foreground">
          {dict.orderConfirmation.items}
        </h2>
        <ul className="mt-4 space-y-3">
          {order.items.map((item) => (
            <li key={item.id} className="flex gap-3">
              <div className="relative size-14 shrink-0 overflow-hidden rounded-md border border-border bg-secondary/40">
                <Image
                  src={item.image || "/placeholder.svg"}
                  alt={item.productName}
                  fill
                  sizes="56px"
                  className="object-cover"
                />
                <span className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-foreground text-[10px] font-bold text-background">
                  {item.quantity}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                {item.brandName && <p className="text-xs text-muted-foreground">{item.brandName}</p>}
                <p className="line-clamp-2 text-sm font-medium text-foreground">{item.productName}</p>
              </div>
              <span className="text-sm font-medium tabular-nums text-foreground">
                {formatPrice(item.lineTotalCents, locale)}
              </span>
            </li>
          ))}
        </ul>

        <Separator className="my-4" />

        {/* Totals */}
        <dl className="space-y-2.5 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{dict.common.subtotal}</dt>
            <dd className="font-medium tabular-nums text-foreground">{formatPrice(order.subtotalCents, locale)}</dd>
          </div>
          {memberDiscountCents > 0 && (
            <div className="flex justify-between text-primary">
              <dt>{dict.cart.memberDiscount}</dt>
              <dd className="font-medium tabular-nums">-{formatPrice(memberDiscountCents, locale)}</dd>
            </div>
          )}
          {personalDiscountCents > 0 && (
            <div className="flex justify-between text-primary">
              <dt>{dict.cart.personalDiscount}</dt>
              <dd className="font-medium tabular-nums">-{formatPrice(personalDiscountCents, locale)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-muted-foreground">{dict.cart.shipping}</dt>
            <dd className="font-medium tabular-nums text-foreground">
              {order.shippingCents === 0 ? dict.cart.shippingFree : formatPrice(order.shippingCents, locale)}
            </dd>
          </div>
        </dl>

        <Separator className="my-4" />

        <div className="flex items-baseline justify-between">
          <span className="font-medium text-foreground">{dict.common.total}</span>
          <span className="font-heading text-xl font-bold tabular-nums text-foreground">
            {formatPrice(order.totalCents, locale)}
          </span>
        </div>

        <Separator className="my-4" />

        {/* Shipping + payment */}
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {dict.orderConfirmation.shipTo}
            </h3>
            <address className="mt-2 text-sm not-italic text-foreground">
              {order.shippingName && <p>{order.shippingName}</p>}
              {order.shippingAddress1 && <p>{order.shippingAddress1}</p>}
              {order.shippingAddress2 && <p>{order.shippingAddress2}</p>}
              <p>
                {[order.shippingPostalCode, order.shippingCity].filter(Boolean).join(" ")}
              </p>
              {order.shippingCountry && <p>{order.shippingCountry}</p>}
              <p className="mt-1 text-muted-foreground">{order.email}</p>
            </address>
          </div>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {dict.orderConfirmation.payment}
            </h3>
            <p className="mt-2 text-sm text-foreground">{paymentLabels[order.paymentMethod] ?? dict.checkout.payCard}</p>
          </div>
        </div>

        {order.trackingNumber && (
          <div className="mt-6 flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm text-foreground">
            <Truck className="size-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{dict.orderConfirmation.trackingTitle}</p>
              <dl className="mt-2 space-y-1 text-muted-foreground">
                {order.carrier && (
                  <div className="flex justify-between gap-4">
                    <dt>{dict.orderConfirmation.carrier}</dt>
                    <dd className="text-foreground">{order.carrier}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-4">
                  <dt>{dict.orderConfirmation.trackingNo}</dt>
                  <dd className="font-mono text-foreground">{order.trackingNumber}</dd>
                </div>
              </dl>
              {order.trackingUrl && (
                <Button
                  className="mt-3"
                  size="sm"
                  render={
                    <a href={order.trackingUrl}>
                      {dict.orderConfirmation.trackParcel}
                    </a>
                  }
                />
              )}
              {shipmentEvents.length > 0 ? (
                <div className="mt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {trackingCopy.history}
                  </p>
                  <div className="mt-3">
                    <ShipmentTimeline
                      events={shipmentEvents.map((event) => ({
                        id: event.id,
                        status: event.status,
                        location: event.location,
                        comment: event.comment,
                        carrier: event.carrier,
                        createdAt: event.createdAt.toISOString(),
                      }))}
                      locale={locale}
                      emptyLabel={trackingCopy.noUpdates}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}

        {order.paymentMethod === "payment_link" && (
          <PaymentLinkCard
            orderNumber={order.orderNumber}
            locale={locale}
            status={paymentLinkRequest?.status ?? (status === "paid" ? "paid" : status === "cancelled" ? "cancelled" : "pending_details")}
            trackingUrl={paymentLinkTrackingUrl}
            paymentInstructions={paymentLinkRequest?.paymentInstructions ?? null}
          />
        )}

        {order.paymentMethod === "paypal" && status === "awaiting_payment" && (
          <div className="mt-6 rounded-lg border border-border bg-secondary/40 p-4 text-sm leading-relaxed text-foreground">
            {isPaypalCheckoutEnabled() ? (
              <>
                <p>{dict.checkout.payPaypalNote}</p>
                {paypal === "cancelled" ? (
                  <p className="mt-2 text-destructive">{dict.checkout.payPaypalCancelled}</p>
                ) : paypal === "failed" || notes.paypal_last_status === "not_completed" ? (
                  <p className="mt-2 text-destructive">{dict.checkout.payPaypalFailed}</p>
                ) : null}
                <PaypalPayButton
                  orderNumber={order.orderNumber}
                  locale={locale}
                  label={dict.checkout.payPaypal}
                  errorLabel={dict.checkout.payPaypalUnavailable}
                />
              </>
            ) : (
              <p>{dict.checkout.payPaypalUnavailable}</p>
            )}
          </div>
        )}

        {order.paymentMethod === "card" && status === "awaiting_payment" && (
          <div className="mt-6 rounded-lg border border-border bg-secondary/40 p-4 text-sm leading-relaxed text-foreground">
            {ZENTHORYX_CARD_CHECKOUT_ENABLED ? <p>{dict.checkout.payCardNote}</p> : <p>{dict.checkout.payCardUnavailable}</p>}
            {cardDeclined ? (
              <p className="mt-2 text-destructive">{dict.checkout.payCardFailed}</p>
            ) : null}
            {cardDeclinedReason ? (
              <p className="mt-1 text-muted-foreground">{cardDeclinedReason}</p>
            ) : null}
            {ZENTHORYX_CARD_CHECKOUT_ENABLED ? (
              <CardPayButton
                orderNumber={order.orderNumber}
                locale={locale}
                label={dict.checkout.payCard}
                errorLabel={dict.checkout.payCardUnavailable}
              />
            ) : null}
          </div>
        )}

        {order.paymentMethod === "ngenius" && status === "awaiting_payment" && (
          <div className="mt-6 rounded-lg border border-border bg-secondary/40 p-4 text-sm leading-relaxed text-foreground">
            {ngeniusAvailable ? (
              <>
                <p>{ngeniusCopy.checkoutNote}</p>
                <CardPayButton
                  orderNumber={order.orderNumber}
                  locale={locale}
                  label={ngeniusCopy.payNow.replace("{eur}", formatPrice(order.totalCents, locale))}
                  errorLabel={ngeniusCopy.paymentFailed}
                  mode="ngenius"
                />
              </>
            ) : (
              <p>{ngeniusCopy.unavailable}</p>
            )}
          </div>
        )}

        {order.paymentMethod === "css_capital" && status === "awaiting_payment" && (
          <div className="mt-6 rounded-lg border border-border bg-secondary/40 p-4 text-sm leading-relaxed text-foreground">
            {cssCapitalAvailable ? (
              <>
                <p>{cssCapitalCopy.checkoutNote}</p>
                {notes.css_capital_last_status === "failed" ? (
                  <p className="mt-2 text-destructive">{cssCapitalCopy.paymentFailed}</p>
                ) : null}
                <CardPayButton
                  orderNumber={order.orderNumber}
                  locale={locale}
                  label={cssCapitalCopy.payNow.replace("{eur}", formatPrice(order.totalCents, locale))}
                  errorLabel={cssCapitalCopy.paymentFailed}
                  mode="css_capital"
                />
              </>
            ) : (
              <p>{cssCapitalCopy.unavailable}</p>
            )}
          </div>
        )}

        {order.paymentMethod === "onipay" && status === "awaiting_payment" && (
          <div className="mt-6 rounded-lg border border-border bg-secondary/40 p-4 text-sm leading-relaxed text-foreground">
            {onipayAvailable ? (
              <>
                <p>{onipayCopy.checkoutNote}</p>
                {notes.onipay_last_status === "failed" || card === "cancelled" ? (
                  <p className="mt-2 text-destructive">{onipayCopy.paymentFailed}</p>
                ) : null}
                <CardPayButton
                  orderNumber={order.orderNumber}
                  locale={locale}
                  label={onipayCopy.payNow.replace("{eur}", formatPrice(order.totalCents, locale))}
                  errorLabel={onipayCopy.paymentFailed}
                  mode="onipay"
                />
              </>
            ) : (
              <p>{CHECKOUT_MAINTENANCE_MODE ? maintenanceCopy.message : onipayCopy.unavailable}</p>
            )}
          </div>
        )}

        {order.paymentMethod === "redsys" && status === "awaiting_payment" && (
          <div className="mt-6 rounded-lg border border-border bg-secondary/40 p-4 text-sm leading-relaxed text-foreground">
            {redsysAvailable ? (
              <>
                <p>{redsysCopy.checkoutNote}</p>
                {card === "return" && notes.redsys_last_status !== "failed" ? (
                  <p className="mt-2 text-muted-foreground">{redsysCopy.paymentPending}</p>
                ) : null}
                {notes.redsys_last_status === "failed" || card === "failed" || card === "cancelled" ? (
                  <p className="mt-2 text-destructive">{redsysCopy.paymentFailed}</p>
                ) : null}
                <CardPayButton
                  orderNumber={order.orderNumber}
                  locale={locale}
                  label={redsysCopy.payNow.replace("{eur}", formatPrice(order.totalCents, locale))}
                  errorLabel={redsysCopy.paymentFailed}
                  mode="redsys"
                />
              </>
            ) : (
              <p>{CHECKOUT_MAINTENANCE_MODE ? maintenanceCopy.message : redsysCopy.unavailable}</p>
            )}
          </div>
        )}

        {order.paymentMethod === "whop" && status === "awaiting_payment" && (
          <div className="mt-6 rounded-lg border border-border bg-secondary/40 p-4 text-sm leading-relaxed text-foreground">
            {whopAvailable ? (
              <>
                <p>{whopCopy.checkoutNote}</p>
                {notes.whop_last_status === "failed" || card === "cancelled" ? (
                  <p className="mt-2 text-destructive">{whopCopy.paymentFailed}</p>
                ) : null}
                <CardPayButton
                  orderNumber={order.orderNumber}
                  locale={locale}
                  label={whopCopy.payNow.replace("{eur}", formatPrice(order.totalCents, locale))}
                  errorLabel={whopCopy.paymentFailed}
                  mode="whop"
                />
              </>
            ) : (
              <p>{CHECKOUT_MAINTENANCE_MODE ? maintenanceCopy.message : whopCopy.unavailable}</p>
            )}
          </div>
        )}

        {order.paymentMethod === "open_banking" && status === "awaiting_payment" && (
          <div className="mt-6 rounded-lg border border-border bg-secondary/40 p-4 text-sm leading-relaxed text-foreground">
            {OPEN_BANKING_CHECKOUT_ENABLED ? (
              <p>{dict.checkout.payOpenBankingNote}</p>
            ) : (
              <p>{dict.checkout.payOpenBankingUnavailable}</p>
            )}
            {bankDeclined ? (
              <p className="mt-2 text-destructive">{dict.checkout.payOpenBankingFailed}</p>
            ) : null}
            {bankDeclinedReason ? (
              <p className="mt-1 text-muted-foreground">{bankDeclinedReason}</p>
            ) : null}
            {OPEN_BANKING_CHECKOUT_ENABLED ? (
              <CardPayButton
                mode="open_banking"
                orderNumber={order.orderNumber}
                locale={locale}
                label={dict.checkout.payOpenBanking}
                errorLabel={dict.checkout.payOpenBankingUnavailable}
              />
            ) : null}
          </div>
        )}

        {awaitingOfflinePayment && (
          <div className="mt-6 flex items-start justify-between gap-4 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm text-foreground">
            <p className="min-w-0">{dict.orderConfirmation.sepaNotice}</p>
            <OrderPaymentInstructions
              orderNumber={order.orderNumber}
              paymentMethod={order.paymentMethod as PaymentMethod}
              amountCents={order.totalCents}
              locale={locale}
              cryptoCoin={cryptoCoin}
              dict={{
                paymentInstructions: dict.orderConfirmation.paymentInstructions,
                iPaidButton: dict.orderConfirmation.iPaidButton,
                showPaymentDetails: dict.orderConfirmation.showPaymentDetails,
                payCard: dict.checkout.payCard,
                paySepa: dict.checkout.paySepa,
                payCrypto: dict.checkout.payCrypto,
                payCryptoNoteText: dict.checkout.payCryptoNoteText,
                payCryptoNetwork: dict.checkout.payCryptoNetwork,
                payCryptoAddress: dict.checkout.payCryptoAddress,
                orderNumber: dict.orderConfirmation.orderNumber,
              }}
            />
          </div>
        )}

        {status === "reviewing_payment" && (
          <div className="mt-6 flex items-start gap-3 rounded-lg border border-blue-500/30 bg-blue-500/5 p-4 text-sm text-foreground">
            <Clock className="size-5 shrink-0 text-blue-600 dark:text-blue-400" />
            <div>
              <p className="font-medium">{dict.orderConfirmation.reviewingPaymentTitle}</p>
              <p className="mt-1 text-muted-foreground">{dict.orderConfirmation.reviewingPaymentText}</p>
            </div>
          </div>
        )}

        {switchOptions.length > 0 && (
          <ChangePaymentMethod
            orderNumber={order.orderNumber}
            options={switchOptions}
            title={dict.checkout.changePaymentMethodTitle}
            hint={dict.checkout.changePaymentMethodHint}
            errorLabel={dict.checkout.changePaymentMethodError}
          />
        )}
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
        <Button variant="outline" render={<Link href={localizedPath(locale, "/account")}>{dict.orderConfirmation.viewOrders}</Link>} />
        <Button render={<Link href={localizedPath(locale, "/catalog")}>{dict.orderConfirmation.continueShopping}</Link>} />
      </div>
    </div>
  )
}
