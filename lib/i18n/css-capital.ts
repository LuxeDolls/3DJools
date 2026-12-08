import type { Locale } from "@/lib/i18n/config"

export type CssCapitalCopy = {
  methodTitle: string
  methodDesc: string
  checkoutNote: string
  payNow: string
  phoneRequired: string
  paymentFailed: string
  unavailable: string
}

const EN: CssCapitalCopy = {
  methodTitle: "Visa / Mastercard (Express Checkout)",
  methodDesc: "Pay via secure hosted Visa & Mastercard checkout",
  checkoutNote:
    "You will be redirected to our secure hosted card checkout page to complete payment. Please include a valid phone number.",
  payNow: "Pay {eur} by card",
  phoneRequired: "Please enter a valid phone number for card checkout.",
  paymentFailed:
    "The card payment could not be completed. Please try again or choose another payment method.",
  unavailable: "Express card checkout is temporarily unavailable.",
}

const COPY: Record<Locale, CssCapitalCopy> = {
  en: EN,
  de: {
    methodTitle: "Visa / Mastercard (Express-Checkout)",
    methodDesc: "Sicher per gehostetem Visa- & Mastercard-Checkout bezahlen",
    checkoutNote:
      "Sie werden zur sicheren gehosteten Kartenzahlungsseite weitergeleitet. Bitte geben Sie eine gültige Telefonnummer an.",
    payNow: "{eur} per Karte bezahlen",
    phoneRequired: "Bitte geben Sie für die Kartenzahlung eine gültige Telefonnummer an.",
    paymentFailed:
      "Die Kartenzahlung konnte nicht abgeschlossen werden. Bitte versuchen Sie es erneut oder wählen Sie eine andere Zahlungsart.",
    unavailable: "Express-Kartenzahlung ist derzeit nicht verfügbar.",
  },
  fr: {
    methodTitle: "Visa / Mastercard (Paiement rapide)",
    methodDesc: "Payer sur la page sécurisée Visa & Mastercard",
    checkoutNote:
      "Vous serez redirigé vers notre page sécurisée de paiement par carte. Veuillez indiquer un numéro de téléphone valide.",
    payNow: "Payer {eur} par carte",
    phoneRequired: "Veuillez saisir un numéro de téléphone valide pour le paiement par carte.",
    paymentFailed:
      "Le paiement par carte n’a pas pu aboutir. Veuillez réessayer ou choisir un autre moyen de paiement.",
    unavailable: "Le paiement rapide par carte est temporairement indisponible.",
  },
  it: {
    methodTitle: "Visa / Mastercard (Checkout rapido)",
    methodDesc: "Paga sulla pagina sicura Visa e Mastercard",
    checkoutNote:
      "Verrai reindirizzato alla nostra pagina sicura per il pagamento con carta. Inserisci un numero di telefono valido.",
    payNow: "Paga {eur} con carta",
    phoneRequired: "Inserisci un numero di telefono valido per il pagamento con carta.",
    paymentFailed:
      "Il pagamento con carta non è andato a buon fine. Riprova o scegli un altro metodo di pagamento.",
    unavailable: "Il checkout rapido con carta è temporaneamente non disponibile.",
  },
  es: {
    methodTitle: "Visa / Mastercard (Pago rápido)",
    methodDesc: "Paga en la página segura de Visa y Mastercard",
    checkoutNote:
      "Serás redirigido a nuestra página segura de pago con tarjeta. Introduce un número de teléfono válido.",
    payNow: "Pagar {eur} con tarjeta",
    phoneRequired: "Introduce un número de teléfono válido para el pago con tarjeta.",
    paymentFailed:
      "El pago con tarjeta no se pudo completar. Inténtalo de nuevo o elige otro método de pago.",
    unavailable: "El pago rápido con tarjeta no está disponible temporalmente.",
  },
  nl: {
    methodTitle: "Visa / Mastercard (Snel betalen)",
    methodDesc: "Betaal via de beveiligde Visa- & Mastercard-betaalpagina",
    checkoutNote:
      "Je wordt doorgestuurd naar onze beveiligde kaartbetaalpagina. Vul een geldig telefoonnummer in.",
    payNow: "{eur} betalen met kaart",
    phoneRequired: "Vul een geldig telefoonnummer in voor kaartbetaling.",
    paymentFailed:
      "De kaartbetaling kon niet worden voltooid. Probeer het opnieuw of kies een andere betaalmethode.",
    unavailable: "Snel betalen met kaart is tijdelijk niet beschikbaar.",
  },
}

export function getCssCapitalCopy(locale: Locale): CssCapitalCopy {
  return COPY[locale] ?? EN
}
