import type { Locale } from "@/lib/i18n/config"

export type RedsysCopy = {
  methodTitle: string
  methodDesc: string
  checkoutNote: string
  payNow: string
  paymentFailed: string
  paymentPending: string
  unavailable: string
}

const EN: RedsysCopy = {
  methodTitle: "Visa / Mastercard",
  methodDesc: "Instant encrypted card checkout with 3D Secure",
  checkoutNote:
    "After placing your order, you will be redirected to our secure bank payment page to pay by Visa or Mastercard with 3D Secure protection. We never see your card details.",
  payNow: "Pay {eur} by card",
  paymentFailed:
    "The card payment could not be completed. Please try again or choose another payment method.",
  paymentPending:
    "Your payment is being confirmed by the bank. This page will update automatically once confirmation arrives.",
  unavailable: "Card payment is temporarily unavailable.",
}

const COPY: Record<Locale, RedsysCopy> = {
  en: EN,
  de: {
    methodTitle: "Visa / Mastercard",
    methodDesc: "Sofortige verschlüsselte Kartenzahlung mit 3D Secure",
    checkoutNote:
      "Nach dem Absenden Ihrer Bestellung werden Sie auf unsere sichere Bank-Zahlungsseite weitergeleitet, um per Visa oder Mastercard mit 3D Secure zu bezahlen. Wir sehen Ihre Kartendaten nicht.",
    payNow: "{eur} per Karte bezahlen",
    paymentFailed:
      "Die Kartenzahlung konnte nicht abgeschlossen werden. Bitte versuchen Sie es erneut oder wählen Sie eine andere Zahlungsart.",
    paymentPending:
      "Ihre Zahlung wird derzeit von der Bank bestätigt. Der Status wird aktualisiert, sobald die Bestätigung vorliegt.",
    unavailable: "Kartenzahlung ist derzeit nicht verfügbar.",
  },
  fr: {
    methodTitle: "Visa / Mastercard",
    methodDesc: "Paiement instantané par carte sécurisé avec 3D Secure",
    checkoutNote:
      "Après la validation de votre commande, vous serez redirigé vers notre page de paiement bancaire sécurisée pour régler par Visa ou Mastercard avec protection 3D Secure. Vos données bancaires ne nous sont jamais communiquées.",
    payNow: "Payer {eur} par carte",
    paymentFailed:
      "Le paiement par carte n’a pas pu aboutir. Veuillez réessayer ou choisir un autre moyen de paiement.",
    paymentPending:
      "Votre paiement est en cours de confirmation par la banque. Le statut sera mis à jour dès réception de la confirmation.",
    unavailable: "Le paiement par carte est temporairement indisponible.",
  },
  it: {
    methodTitle: "Visa / Mastercard",
    methodDesc: "Pagamento istantaneo con carta protetto da 3D Secure",
    checkoutNote:
      "Dopo aver confermato l’ordine, verrai reindirizzato alla nostra pagina di pagamento bancaria sicura per pagare con Visa o Mastercard con protezione 3D Secure. Non visualizziamo mai i dati della tua carta.",
    payNow: "Paga {eur} con carta",
    paymentFailed:
      "Il pagamento con carta non è andato a buon fine. Riprova o scegli un altro metodo di pagamento.",
    paymentPending:
      "Il pagamento è in fase di conferma da parte della banca. Lo stato si aggiornerà non appena arriverà la conferma.",
    unavailable: "Il pagamento con carta è temporaneamente non disponibile.",
  },
  es: {
    methodTitle: "Visa / Mastercard",
    methodDesc: "Pago instantáneo con tarjeta cifrado con 3D Secure",
    checkoutNote:
      "Al realizar tu pedido, serás redirigido a nuestra pasarela bancaria segura para pagar con Visa o Mastercard con protección 3D Secure. Nunca tenemos acceso a los datos de tu tarjeta.",
    payNow: "Pagar {eur} con tarjeta",
    paymentFailed:
      "El pago con tarjeta no se pudo completar. Inténtalo de nuevo o elige otro método de pago.",
    paymentPending:
      "Tu pago está siendo confirmado por el banco. El estado se actualizará en cuanto llegue la confirmación.",
    unavailable: "El pago con tarjeta no está disponible temporalmente.",
  },
  nl: {
    methodTitle: "Visa / Mastercard",
    methodDesc: "Direct versleuteld betalen met kaart en 3D Secure",
    checkoutNote:
      "Na het plaatsen van je bestelling word je doorgestuurd naar onze beveiligde bankbetaalpagina om te betalen met Visa of Mastercard met 3D Secure-beveiliging. Wij zien je kaartgegevens nooit.",
    payNow: "{eur} betalen met kaart",
    paymentFailed:
      "De kaartbetaling kon niet worden voltooid. Probeer het opnieuw of kies een andere betaalmethode.",
    paymentPending:
      "Je betaling wordt bevestigd door de bank. De status wordt bijgewerkt zodra de bevestiging binnen is.",
    unavailable: "Kaartbetaling is tijdelijk niet beschikbaar.",
  },
}

export function getRedsysCopy(locale: Locale): RedsysCopy {
  return COPY[locale] ?? EN
}
