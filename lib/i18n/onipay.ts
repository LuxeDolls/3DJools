import type { Locale } from "@/lib/i18n/config"

export type OnipayCopy = {
  methodTitle: string
  methodDesc: string
  checkoutNote: string
  payNow: string
  paymentFailed: string
  unavailable: string
}

const EN: OnipayCopy = {
  methodTitle: "Visa / Mastercard",
  methodDesc: "Encrypted hosted checkout for Visa & Mastercard cards",
  checkoutNote:
    "After placing your order, you will be redirected to our secure payment page to pay by Visa or Mastercard. We never see your card number.",
  payNow: "Pay {eur} by card",
  paymentFailed:
    "The card payment could not be completed. Please try again or choose another payment method.",
  unavailable: "Card payment is temporarily unavailable.",
}

const COPY: Record<Locale, OnipayCopy> = {
  en: EN,
  de: {
    methodTitle: "Visa / Mastercard",
    methodDesc: "Verschlüsselter Checkout für Visa- & Mastercard-Karten",
    checkoutNote:
      "Nach dem Absenden Ihrer Bestellung werden Sie auf unsere sichere Zahlungsseite weitergeleitet, um per Visa oder Mastercard zu bezahlen. Wir sehen Ihre Kartennummer nicht.",
    payNow: "{eur} per Karte bezahlen",
    paymentFailed:
      "Die Kartenzahlung konnte nicht abgeschlossen werden. Bitte versuchen Sie es erneut oder wählen Sie eine andere Zahlungsart.",
    unavailable: "Kartenzahlung ist derzeit nicht verfügbar.",
  },
  fr: {
    methodTitle: "Visa / Mastercard",
    methodDesc: "Paiement sécurisé par carte Visa et Mastercard",
    checkoutNote:
      "Après la validation de votre commande, vous serez redirigé vers notre page de paiement sécurisée pour régler par Visa ou Mastercard. Votre numéro de carte ne nous est jamais communiqué.",
    payNow: "Payer {eur} par carte",
    paymentFailed:
      "Le paiement par carte n’a pas pu aboutir. Veuillez réessayer ou choisir un autre moyen de paiement.",
    unavailable: "Le paiement par carte est temporairement indisponible.",
  },
  it: {
    methodTitle: "Visa / Mastercard",
    methodDesc: "Checkout crittografato per carte Visa e Mastercard",
    checkoutNote:
      "Dopo aver confermato l’ordine, verrai reindirizzato alla nostra pagina di pagamento sicura per pagare con Visa o Mastercard. Non visualizziamo mai il numero della tua carta.",
    payNow: "Paga {eur} con carta",
    paymentFailed:
      "Il pagamento con carta non è andato a buon fine. Riprova o scegli un altro metodo di pagamento.",
    unavailable: "Il pagamento con carta è temporaneamente non disponibile.",
  },
  es: {
    methodTitle: "Visa / Mastercard",
    methodDesc: "Pago cifrado para tarjetas Visa y Mastercard",
    checkoutNote:
      "Al realizar tu pedido, serás redirigido a nuestra página de pago segura para abonar con Visa o Mastercard. Nunca tenemos acceso al número de tu tarjeta.",
    payNow: "Pagar {eur} con tarjeta",
    paymentFailed:
      "El pago con tarjeta no se pudo completar. Inténtalo de nuevo o elige otro método de pago.",
    unavailable: "El pago con tarjeta no está disponible temporalmente.",
  },
  nl: {
    methodTitle: "Visa / Mastercard",
    methodDesc: "Versleuteld afrekenen met Visa- & Mastercard-kaarten",
    checkoutNote:
      "Na het plaatsen van je bestelling word je doorgestuurd naar onze beveiligde betaalpagina om met Visa of Mastercard te betalen. Wij zien je kaartnummer nooit.",
    payNow: "{eur} betalen met kaart",
    paymentFailed:
      "De kaartbetaling kon niet worden voltooid. Probeer het opnieuw of kies een andere betaalmethode.",
    unavailable: "Kaartbetaling is tijdelijk niet beschikbaar.",
  },
}

export function getOnipayCopy(locale: Locale): OnipayCopy {
  return COPY[locale] ?? EN
}
