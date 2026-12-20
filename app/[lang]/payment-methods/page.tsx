import Image from "next/image"
import { isPaypalCheckoutEnabled } from "@/lib/payments/paypal-availability"
import { CARD_CHECKOUT_ENABLED, OPEN_BANKING_CHECKOUT_ENABLED } from "@/lib/payments/cardholder"
import { BANK_TRANSFER_CHECKOUT_ENABLED, BANK_TRANSFER_OFF_METHODS_NOTE } from "@/lib/payments/bank-transfer"
import { WHOP_CHECKOUT_ENABLED } from "@/lib/payments/whop"
import { WHOP_PAYMENT_POLICY, WHOP_PROVIDER_DETAILS } from "@/lib/payments/whop-policy"
import { INSTALLMENTS_CHECKOUT_ENABLED } from "@/lib/installments"
import Link from "next/link"
import { CreditCard, Landmark, Building2, CalendarClock, ShieldCheck } from "lucide-react"
import { isLocale, type Locale } from "@/lib/i18n/config"
import { getDictionary } from "@/lib/i18n/get-dictionary"
import { localizedPath } from "@/lib/i18n/paths"
import { Breadcrumb } from "@/components/breadcrumb"

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  const locale: Locale = isLocale(lang) ? lang : "en"
  const dict = await getDictionary(locale)
  return { title: dict.footer.paymentMethods }
}

export default async function PaymentMethodsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  const locale: Locale = isLocale(lang) ? lang : "en"
  const dict = await getDictionary(locale)
  const whopPolicy = WHOP_PAYMENT_POLICY[locale]

  const methods = [
    ...(CARD_CHECKOUT_ENABLED || WHOP_CHECKOUT_ENABLED
      ? [{ icon: CreditCard, title: dict.checkout.payCard, desc: dict.checkout.payCardDesc }]
      : []),
    ...(OPEN_BANKING_CHECKOUT_ENABLED
      ? [{ icon: Building2, title: dict.checkout.payOpenBanking, desc: dict.checkout.payOpenBankingDesc }]
      : []),
    ...(BANK_TRANSFER_CHECKOUT_ENABLED
      ? [{ icon: Landmark, title: dict.checkout.paySepa, desc: dict.checkout.paySepaDesc }]
      : []),
    ...(isPaypalCheckoutEnabled()
      ? [{ icon: Landmark, mark: "/payments/paypal.svg", title: dict.checkout.payPaypal, desc: dict.checkout.payPaypalDesc }]
      : []),
    ...(INSTALLMENTS_CHECKOUT_ENABLED
      ? [
          {
            icon: CalendarClock,
            title: dict.checkout.payInstallments,
            desc: `${dict.checkout.payInstallmentsDesc} — ${dict.checkout.payInstallmentsMinNote}`,
          },
        ]
      : []),
  ]

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Breadcrumb
        locale={locale}
        items={[{ label: dict.common.home, href: "/" }, { label: dict.footer.paymentMethods }]}
      />
      <h1 className="mt-4 font-heading text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
        {dict.footer.paymentMethods}
      </h1>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {methods.map((m) => (
          <div
            key={`${m.title}-${m.desc}`}
            className="rounded-lg border border-border bg-card p-5"
          >
            <span className="flex h-11 items-center justify-center rounded-md bg-primary/10 px-3 text-primary">
              {"mark" in m && m.mark ? (
                <span className="flex h-7 items-center rounded-sm bg-white px-1.5">
                  <Image src={m.mark} alt="" width={72} height={18} className="h-[18px] w-auto" />
                </span>
              ) : (
                <m.icon className="size-5" />
              )}
            </span>
            <h2 className="mt-4 font-heading text-base font-bold text-foreground">{m.title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{m.desc}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 rounded-lg border border-border bg-secondary/40 p-5 text-sm leading-relaxed text-muted-foreground">
        <p>
          {methods.length === 0
            ? dict.checkout.payCardGatewayNotice
            : !BANK_TRANSFER_CHECKOUT_ENABLED
              ? BANK_TRANSFER_OFF_METHODS_NOTE[locale]
              : dict.checkout.payMethodsNote}
        </p>
      </div>

      {WHOP_CHECKOUT_ENABLED && (
        <section
          aria-labelledby="whop-provider-heading"
          className="mt-8 rounded-lg border border-border bg-card p-6"
        >
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <h2
              id="whop-provider-heading"
              className="font-heading text-lg font-bold tracking-tight text-foreground"
            >
              {whopPolicy.heading}
            </h2>
          </div>

          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{whopPolicy.intro}</p>

          <dl className="mt-5 grid gap-3 border-t border-border pt-5 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs font-medium text-muted-foreground">{whopPolicy.labels.provider}</dt>
              <dd className="mt-0.5 font-medium text-foreground">
                {WHOP_PROVIDER_DETAILS.legalName} ({WHOP_PROVIDER_DETAILS.jurisdiction})
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">{whopPolicy.labels.address}</dt>
              <dd className="mt-0.5 text-foreground">{WHOP_PROVIDER_DETAILS.address}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">{whopPolicy.labels.website}</dt>
              <dd className="mt-0.5">
                <a
                  href={WHOP_PROVIDER_DETAILS.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-foreground underline underline-offset-2 hover:text-primary"
                >
                  {WHOP_PROVIDER_DETAILS.website}
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">{whopPolicy.labels.supportEmail}</dt>
              <dd className="mt-0.5">
                <a
                  href={`mailto:${WHOP_PROVIDER_DETAILS.supportEmail}`}
                  className="text-foreground underline underline-offset-2 hover:text-primary"
                >
                  {WHOP_PROVIDER_DETAILS.supportEmail}
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">{whopPolicy.labels.merchantProfile}</dt>
              <dd className="mt-0.5">
                <a
                  href={WHOP_PROVIDER_DETAILS.merchantUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-foreground underline underline-offset-2 hover:text-primary"
                >
                  {WHOP_PROVIDER_DETAILS.merchantTitle} ({WHOP_PROVIDER_DETAILS.merchantUrl.replace(/^https?:\/\//, "")})
                </a>
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-muted-foreground">{whopPolicy.labels.businessId}</dt>
              <dd className="mt-0.5 font-mono text-xs text-foreground">{WHOP_PROVIDER_DETAILS.businessId}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium text-muted-foreground">{whopPolicy.labels.storeWebsite}</dt>
              <dd className="mt-0.5">
                <a
                  href={WHOP_PROVIDER_DETAILS.storeWebsite}
                  className="text-foreground underline underline-offset-2 hover:text-primary"
                >
                  {WHOP_PROVIDER_DETAILS.storeWebsite}
                </a>
              </dd>
            </div>
          </dl>

          <p className="mt-5 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
            {whopPolicy.statementNote}
          </p>
        </section>
      )}

      <p className="mt-10 border-t border-border pt-6 text-sm text-muted-foreground">
        {dict.legal.contactPrompt}{" "}
        <Link href={localizedPath(locale, "/contact")} className="underline underline-offset-2 hover:text-foreground">
          {dict.legal.contactLink}
        </Link>
      </p>
    </div>
  )
}
