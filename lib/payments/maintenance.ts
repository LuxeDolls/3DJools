import type { Locale } from "@/lib/i18n/config"

/** Set to false to re-enable checkout payments after maintenance. */
export const CHECKOUT_MAINTENANCE_MODE = false

export type CheckoutMaintenanceCopy = {
  title: string
  message: string
}

const MAINTENANCE_COPY: Record<Locale, CheckoutMaintenanceCopy> = {
  en: {
    title: "Technical maintenance in progress",
    message:
      "Technical maintenance is currently underway. Payments are temporarily unavailable. Please try again in a few hours.",
  },
  de: {
    title: "Technische Wartungsarbeiten",
    message:
      "Derzeit werden technische Wartungsarbeiten durchgeführt. Zahlungen sind vorübergehend nicht verfügbar. Bitte versuchen Sie es in einigen Stunden erneut.",
  },
  fr: {
    title: "Maintenance technique en cours",
    message:
      "Des travaux de maintenance technique sont actuellement en cours. Les paiements sont temporairement indisponibles. Veuillez réessayer dans quelques heures.",
  },
  it: {
    title: "Manutenzione tecnica in corso",
    message:
      "Sono attualmente in corso lavori di manutenzione tecnica. I pagamenti sono temporaneamente non disponibili. Riprova tra qualche ora.",
  },
  es: {
    title: "Mantenimiento técnico en curso",
    message:
      "En este momento se están realizando tareas de mantenimiento técnico. Los pagos no están disponibles temporalmente. Inténtalo de nuevo en unas horas.",
  },
  nl: {
    title: "Technische werkzaamheden bezig",
    message:
      "Er vinden momenteel technische werkzaamheden plaats. Betalingen zijn tijdelijk niet beschikbaar. Probeer het over enkele uren opnieuw.",
  },
}

export function getCheckoutMaintenanceCopy(locale: Locale): CheckoutMaintenanceCopy {
  return MAINTENANCE_COPY[locale] ?? MAINTENANCE_COPY.en
}
