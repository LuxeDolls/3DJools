import Link from "next/link"
import { ArrowRight, Snowflake, Truck } from "lucide-react"
import type { Locale } from "@/lib/i18n/config"
import { localizedPath } from "@/lib/i18n/paths"

type BannerCopy = {
  badge: string
  pill: string
  title: string
  subtitle: string
  cta: string
}

const COPY: Record<Locale, BannerCopy> = {
  en: {
    badge: "Christmas Holidays Only",
    pill: "5-DAY EXPRESS",
    title: "We launched 5-Day Express Delivery for the Christmas holidays",
    subtitle: "Priority 5-day EU express shipping is now live — available exclusively for the Christmas holiday season.",
    cta: "Shop catalog",
  },
  de: {
    badge: "Nur zu den Weihnachtsfeiertagen",
    pill: "5-TAGE-EXPRESS",
    title: "5-Tage-Expressversand für die Weihnachtsfeiertage gestartet",
    subtitle: "Unser priorisierter 5-Tage-EU-Expressversand ist ab sofort aktiv — exklusiv während der Weihnachtsfeiertage.",
    cta: "Zum Katalog",
  },
  fr: {
    badge: "Uniquement pour les fêtes de Noël",
    pill: "EXPRESS 5 JOURS",
    title: "Livraison Express 5 jours lancée pour les fêtes de Noël",
    subtitle: "Notre livraison express UE en 5 jours est désormais disponible — valable exclusivement pendant les fêtes de Noël.",
    cta: "Voir le catalogue",
  },
  it: {
    badge: "Solo per le festività natalizie",
    pill: "EXPRESS 5 GIORNI",
    title: "Attivata la spedizione Express in 5 giorni per le feste di Natale",
    subtitle: "La spedizione prioritaria UE in 5 giorni è ora attiva — valida esclusivamente durante le festività natalizie.",
    cta: "Vai al catalogo",
  },
  es: {
    badge: "Solo durante las fiestas de Navidad",
    pill: "EXPRESS 5 DÍAS",
    title: "Lanzamos el envío Express en 5 días para las fiestas de Navidad",
    subtitle: "Nuestro envío prioritario UE en 5 días ya está activo — disponible exclusivamente durante las fiestas navideñas.",
    cta: "Ver catálogo",
  },
  nl: {
    badge: "Alleen tijdens de kerstdagen",
    pill: "5-DAGEN EXPRESS",
    title: "5-dagen Expresslevering gelanceerd voor de kerstdagen",
    subtitle: "Onze prioritaire EU-expresslevering binnen 5 dagen is nu actief — exclusief geldig tijdens de kerstperiode.",
    cta: "Bekijk aanbod",
  },
}

export function HolidayExpressBanner({ locale }: { locale: Locale }) {
  const c = COPY[locale] ?? COPY.en

  return (
    <section aria-labelledby="holiday-express-title" className="px-2 pt-3 sm:px-4 sm:pt-4">
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-2xl bg-signal text-signal-foreground sm:rounded-3xl">
        <div className="bg-dots pointer-events-none absolute inset-0 opacity-35" aria-hidden="true" />

        <div className="relative flex flex-col gap-3 px-4 py-3.5 sm:px-6 sm:py-4 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
            <div className="flex shrink-0 items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-signal-foreground px-3 py-1 font-mono text-[11px] font-bold tracking-wide text-signal uppercase">
                <Truck className="size-3.5" aria-hidden="true" />
                {c.pill}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-signal-foreground/12 px-2.5 py-1 text-xs font-semibold ring-1 ring-signal-foreground/20">
                <Snowflake className="size-3.5" aria-hidden="true" />
                {c.badge}
              </span>
            </div>

            <div className="min-w-0">
              <h2 id="holiday-express-title" className="font-heading text-base leading-snug font-bold text-balance sm:text-lg">
                {c.title}
              </h2>
              <p className="text-pretty text-xs leading-relaxed text-signal-foreground/85 sm:text-sm">
                {c.subtitle}
              </p>
            </div>
          </div>

          <Link
            href={localizedPath(locale, "/catalog")}
            className="group inline-flex h-10 w-fit shrink-0 items-center gap-2 rounded-full bg-signal-foreground pr-3.5 pl-4 text-xs font-semibold text-signal transition-transform hover:scale-[1.02] sm:text-sm"
          >
            {c.cta}
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  )
}
