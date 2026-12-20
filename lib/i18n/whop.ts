import type { Locale } from "@/lib/i18n/config"

export type WhopCopy = {
  methodTitle: string
  methodDesc: string
  checkoutNote: string
  payNow: string
  paymentFailed: string
  unavailable: string
}

const EN: WhopCopy = {
  methodTitle: "Visa / Mastercard / Apple Pay",
  methodDesc: "Instant encrypted checkout by card, Apple Pay or Google Pay",
  checkoutNote:
    "After placing your order, you will be redirected to our secure payment page to pay instantly by Visa, Mastercard, Apple Pay or Google Pay. We never see your card details.",
  payNow: "Pay {eur} by card",
  paymentFailed:
    "The card payment could not be completed. Please try again or choose another payment method.",
  unavailable: "Card payment is temporarily unavailable.",
}

const COPY: Record<Locale, WhopCopy> = {
  en: EN,
  de: {
    methodTitle: "Visa / Mastercard / Apple Pay",
    methodDesc: "Sofortiger verschlüsselter Checkout per Karte, Apple Pay oder Google Pay",
    checkoutNote:
      "Nach dem Absenden Ihrer Bestellung werden Sie auf unsere sichere Zahlungsseite weitergeleitet, um sofort per Visa, Mastercard, Apple Pay oder Google Pay zu bezahlen. Wir sehen Ihre Kartendaten nicht.",
    payNow: "{eur} per Karte bezahlen",
    paymentFailed:
      "Die Kartenzahlung konnte nicht abgeschlossen werden. Bitte versuchen Sie es erneut oder wählen Sie eine andere Zahlungsart.",
    unavailable: "Kartenzahlung ist derzeit nicht verfügbar.",
  },
  fr: {
    methodTitle: "Visa / Mastercard / Apple Pay",
    methodDesc: "Paiement instantané sécurisé par carte, Apple Pay ou Google Pay",
    checkoutNote:
      "Après la validation de votre commande, vous serez redirigé vers notre page de paiement sécurisée pour régler instantanément par Visa, Mastercard, Apple Pay ou Google Pay. Vos données bancaires ne nous sont jamais communiquées.",
    payNow: "Payer {eur} par carte",
    paymentFailed:
      "Le paiement par carte n’a pas pu aboutir. Veuillez réessayer ou choisir un autre moyen de paiement.",
    unavailable: "Le paiement par carte est temporairement indisponible.",
  },
  it: {
    methodTitle: "Visa / Mastercard / Apple Pay",
    methodDesc: "Checkout immediato crittografato con carta, Apple Pay o Google Pay",
    checkoutNote:
      "Dopo aver confermato l’ordine, verrai reindirizzato alla nostra pagina di pagamento sicura per pagare subito con Visa, Mastercard, Apple Pay o Google Pay. Non visualizziamo mai i dati della tua carta.",
    payNow: "Paga {eur} con carta",
    paymentFailed:
      "Il pagamento con carta non è andato a buon fine. Riprova o scegli un altro metodo di pagamento.",
    unavailable: "Il pagamento con carta è temporaneamente non disponibile.",
  },
  es: {
    methodTitle: "Visa / Mastercard / Apple Pay",
    methodDesc: "Pago instantáneo cifrado con tarjeta, Apple Pay o Google Pay",
    checkoutNote:
      "Al realizar tu pedido, serás redirigido a nuestra página de pago segura para abonar al instante con Visa, Mastercard, Apple Pay o Google Pay. Nunca tenemos acceso a los datos de tu tarjeta.",
    payNow: "Pagar {eur} con tarjeta",
    paymentFailed:
      "El pago con tarjeta no se pudo completar. Inténtalo de nuevo o elige otro método de pago.",
    unavailable: "El pago con tarjeta no está disponible temporalmente.",
  },
  nl: {
    methodTitle: "Visa / Mastercard / Apple Pay",
    methodDesc: "Direct versleuteld afrekenen met kaart, Apple Pay of Google Pay",
    checkoutNote:
      "Na het plaatsen van je bestelling word je doorgestuurd naar onze beveiligde betaalpagina om direct te betalen met Visa, Mastercard, Apple Pay of Google Pay. Wij zien je kaartgegevens nooit.",
    payNow: "{eur} betalen met kaart",
    paymentFailed:
      "De kaartbetaling kon niet worden voltooid. Probeer het opnieuw of kies een andere betaalmethode.",
    unavailable: "Kaartbetaling is tijdelijk niet beschikbaar.",
  },
}

export function getWhopCopy(locale: Locale): WhopCopy {
  return COPY[locale] ?? EN
}
