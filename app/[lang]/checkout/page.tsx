import { AlertTriangle } from "lucide-react"
import { isLocale, type Locale } from "@/lib/i18n/config"
import { getDictionary } from "@/lib/i18n/get-dictionary"
import { Breadcrumb } from "@/components/breadcrumb"
import { CheckoutView } from "@/components/checkout/checkout-view"
import { NGENIUS_CHECKOUT_ENABLED, ngeniusConfigured } from "@/lib/payments/ngenius"
import { CSS_CAPITAL_CHECKOUT_ENABLED, cssCapitalConfigured } from "@/lib/payments/css-capital"
import { ONIPAY_CHECKOUT_ENABLED, onipayConfigured } from "@/lib/payments/onipay"
import { WHOP_CHECKOUT_ENABLED, whopConfigured } from "@/lib/payments/whop"
import { REDSYS_CHECKOUT_ENABLED, redsysConfigured } from "@/lib/payments/redsys"
import { isPaymentLinkEnabled } from "@/lib/payments/payment-link"
import { CHECKOUT_MAINTENANCE_MODE, getCheckoutMaintenanceCopy } from "@/lib/payments/maintenance"

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  const locale: Locale = isLocale(lang) ? lang : "en"
  const dict = await getDictionary(locale)
  return { title: dict.checkout.title }
}

export default async function CheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ lang: string }>
  searchParams: Promise<{ error?: string | string[] }>
}) {
  const { lang } = await params
  const { error } = await searchParams
  const locale: Locale = isLocale(lang) ? lang : "en"
  const dict = await getDictionary(locale)
  const initialError = Array.isArray(error) ? error[0] : error
  const ngeniusEnabled = !CHECKOUT_MAINTENANCE_MODE && NGENIUS_CHECKOUT_ENABLED && ngeniusConfigured()
  const cssCapitalEnabled = !CHECKOUT_MAINTENANCE_MODE && CSS_CAPITAL_CHECKOUT_ENABLED && cssCapitalConfigured()
  const onipayEnabled = !CHECKOUT_MAINTENANCE_MODE && ONIPAY_CHECKOUT_ENABLED && onipayConfigured()
  const whopEnabled = !CHECKOUT_MAINTENANCE_MODE && WHOP_CHECKOUT_ENABLED && whopConfigured()
  const redsysEnabled = !CHECKOUT_MAINTENANCE_MODE && REDSYS_CHECKOUT_ENABLED && redsysConfigured()
  const paymentLinkEnabled = !CHECKOUT_MAINTENANCE_MODE && (await isPaymentLinkEnabled())
  const maintenanceCopy = getCheckoutMaintenanceCopy(locale)

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:py-8">
      <Breadcrumb
        locale={locale}
        items={[
          { label: dict.common.home, href: "/" },
          { label: dict.cart.title, href: "/cart" },
          { label: dict.checkout.title },
        ]}
      />
      <h1 className="mt-3 font-heading text-2xl font-bold tracking-tight text-foreground sm:mt-4 sm:text-3xl">
        {dict.checkout.title}
      </h1>
      {CHECKOUT_MAINTENANCE_MODE && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-3 rounded-lg border border-destructive/35 bg-destructive/10 px-4 py-3.5 text-sm leading-relaxed text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <p className="font-semibold">{maintenanceCopy.title}</p>
            <p className="mt-0.5">{maintenanceCopy.message}</p>
          </div>
        </div>
      )}
      <div className="mt-5 sm:mt-8">
        <CheckoutView
          locale={locale}
          initialError={initialError}
          redsysEnabled={redsysEnabled}
          ngeniusEnabled={ngeniusEnabled}
          cssCapitalEnabled={cssCapitalEnabled}
          onipayEnabled={onipayEnabled}
          whopEnabled={whopEnabled}
          paymentLinkEnabled={paymentLinkEnabled}
        />
      </div>
    </div>
  )
}
