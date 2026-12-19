import type { Locale } from "@/lib/i18n/config"

export type PaymentLinkCopy = {
  methodTitle: string
  methodDesc: string
  confirmedMethodLabel: string
  // Order card states
  pendingTitle: string
  pendingBody: string
  readyTitle: string
  readyBody: string
  payButton: string
  guidanceTitle: string
  guidancePoints: string[]
  instructionsLabel: string
  reportButton: string
  reportNotePlaceholder: string
  reportSubmitting: string
  reportError: string
  verifyingTitle: string
  verifyingBody: string
  paidTitle: string
  paidBody: string
  cancelledTitle: string
  cancelledBody: string
  // Emails (100% localized per order locale)
  orderReceivedSubject: (orderNumber: string) => string
  orderReceivedHeading: string
  orderReceivedIntro: (orderNumber: string, amount: string) => string
  orderReceivedNote: string
  orderViewButton: string
  linkReadySubject: (orderNumber: string) => string
  linkReadyHeading: string
  linkReadyIntro: (orderNumber: string, amount: string) => string
  linkReadyPayButton: string
  linkReadyReturnHint: string
  linkReadyPdfNote: string
  signatureClosing: string
  // PDF Invoice labels (ASCII-safe WinAnsi characters)
  pdfTitle: string
  pdfSellerLabel: string
  pdfCustomerLabel: string
  pdfOrderLabel: string
  pdfDateLabel: string
  pdfPaymentMethodLabel: string
  pdfItemCol: string
  pdfQtyCol: string
  pdfTotalCol: string
  pdfSubtotalLabel: string
  pdfDiscountLabel: string
  pdfShippingLabel: string
  pdfFreeLabel: string
  pdfTotalVatLabel: string
  pdfVatNote: string
  pdfLinkLabel: string
  pdfInstructionsLabel: string
}

const COPY: Record<Locale, PaymentLinkCopy> = {
  en: {
    methodTitle: "Secure payment link",
    methodDesc: "Place your order now and receive a personal Stripe payment link by email and on your order page (Visa, Mastercard, Apple Pay, Google Pay).",
    confirmedMethodLabel: "Secure payment link (verified by operator)",
    pendingTitle: "Preparing your secure payment link",
    pendingBody: "Your order has been received and is pending payment. Our team is generating your personal payment link and will send it to your email and display it right here shortly. Shipment starts only after payment is verified.",
    readyTitle: "Your secure payment link is ready",
    readyBody: "Use the button below to pay the exact order amount. After completing the payment, return to this page and click \"I have paid\" so our team can verify it.",
    payButton: "Pay securely now",
    guidanceTitle: "Before you pay",
    guidancePoints: [
      "If paying by card, call your bank beforehand and ask them to authorize this international e-commerce payment.",
      "If the first attempt is declined, do not retry until your bank confirms the card is cleared.",
      "Whenever available, use Apple Pay or Google Pay instead of typing your card number manually.",
      "Pay the exact order amount shown on this page.",
      "After paying, return here and click \"I have paid\" — dispatch starts once our team verifies the payment.",
    ],
    instructionsLabel: "Additional payment instructions",
    reportButton: "I have paid",
    reportNotePlaceholder: "Optional note (e.g. payment time or last 4 digits)",
    reportSubmitting: "Sending report...",
    reportError: "Could not submit your payment report. Please refresh and try again.",
    verifyingTitle: "Payment report received — verifying",
    verifyingBody: "Thank you! We received your notice that the payment was completed. Our billing team is verifying the transaction now. Your order status will update to Paid and you will receive a confirmation email once verified.",
    paidTitle: "Payment verified",
    paidBody: "Your payment via secure payment link has been verified by our team. Your order is confirmed and queued for dispatch.",
    cancelledTitle: "Payment link cancelled",
    cancelledBody: "This payment request has been cancelled. If you still want to order, please place a new order or contact info@3deureka.com.",
    orderReceivedSubject: (n) => `Order ${n} received — payment link on the way (3DEureka)`,
    orderReceivedHeading: "Order received — payment link coming shortly",
    orderReceivedIntro: (n, amount) =>
      `Thank you for your order ${n} (${amount}). Your order is reserved with status Pending while our team prepares your personal secure payment link.`,
    orderReceivedNote:
      "No payment has been charged yet. As soon as your secure payment link is ready, we will send it to this email address with your PDF invoice and show it on your order page.",
    orderViewButton: "View your order",
    linkReadySubject: (n) => `Your payment link for order ${n} is ready (3DEureka)`,
    linkReadyHeading: "Your secure payment link is ready",
    linkReadyIntro: (n, amount) =>
      `Your personal payment link for order ${n} (${amount}) is ready. Use the button below to complete your payment safely.`,
    linkReadyPayButton: "Open secure payment link",
    linkReadyReturnHint:
      "After completing the payment, please return to your order page and click \"I have paid\". Dispatch begins only after our team verifies your payment.",
    linkReadyPdfNote: "Your proforma invoice is attached as a PDF.",
    signatureClosing: "Best regards,",
    pdfTitle: "PROFORMA INVOICE / PAYMENT LINK",
    pdfSellerLabel: "Seller",
    pdfCustomerLabel: "Bill / Ship To",
    pdfOrderLabel: "Order Number",
    pdfDateLabel: "Date",
    pdfPaymentMethodLabel: "Payment Method",
    pdfItemCol: "Item",
    pdfQtyCol: "Qty",
    pdfTotalCol: "Amount (EUR)",
    pdfSubtotalLabel: "Subtotal",
    pdfDiscountLabel: "Discount",
    pdfShippingLabel: "Shipping",
    pdfFreeLabel: "Free",
    pdfTotalVatLabel: "Total due (incl. 21% VAT)",
    pdfVatNote: "All prices in EUR, Belgian VAT (21%) included where applicable.",
    pdfLinkLabel: "Secure Payment Link",
    pdfInstructionsLabel: "Payment Instructions",
  },
  de: {
    methodTitle: "Sicherer Zahlungslink",
    methodDesc: "Bestellen Sie jetzt und erhalten Sie Ihren persönlichen Zahlungslink per E-Mail und auf Ihrer Bestellseite (Visa, Mastercard, Apple Pay, Google Pay).",
    confirmedMethodLabel: "Sicherer Zahlungslink (vom Team bestätigt)",
    pendingTitle: "Ihr sicherer Zahlungslink wird vorbereitet",
    pendingBody: "Ihre Bestellung ist eingegangen und wartet auf Zahlung. Unser Team erstellt Ihren persönlichen Zahlungslink und sendet ihn in Kürze per E-Mail sowie direkt auf diese Seite. Der Versand startet erst nach Zahlungsprüfung.",
    readyTitle: "Ihr sicherer Zahlungslink ist bereit",
    readyBody: "Klicken Sie unten, um den genauen Bestellbetrag sicher zu bezahlen. Kehren Sie danach auf diese Seite zurück und klicken Sie auf „Ich habe bezahlt“, damit unser Team die Zahlung prüfen kann.",
    payButton: "Jetzt sicher bezahlen",
    guidanceTitle: "Wichtige Hinweise vor der Zahlung",
    guidancePoints: [
      "Bei Kartenzahlung rufen Sie bitte vorab Ihre Bank an und lassen Sie diese Zahlung freischalten.",
      "Falls der erste Versuch abgelehnt wird, wiederholen Sie ihn bitte erst nach Rücksprache mit Ihrer Bank.",
      "Nutzen Sie nach Möglichkeit Apple Pay oder Google Pay statt manueller Karteneingabe.",
      "Zahlen Sie bitte exakt den angezeigten Bestellbetrag.",
      "Kehren Sie nach der Zahlung hierher zurück und klicken Sie auf „Ich habe bezahlt“ — der Versand startet erst nach Bestätigung.",
    ],
    instructionsLabel: "Zusätzliche Zahlungshinweise",
    reportButton: "Ich habe bezahlt",
    reportNotePlaceholder: "Optionaler Hinweis (z. B. Uhrzeit oder letzte 4 Ziffern)",
    reportSubmitting: "Wird gesendet...",
    reportError: "Meldung konnte nicht gesendet werden. Bitte laden Sie die Seite neu.",
    verifyingTitle: "Zahlungsmeldung erhalten — Prüfung läuft",
    verifyingBody: "Vielen Dank! Wir haben Ihre Zahlungsmeldung erhalten. Unser Team prüft den Zahlungseingang manuell. Nach Bestätigung ändert sich der Bestellstatus auf Bezahlt und Sie erhalten eine E-Mail.",
    paidTitle: "Zahlung bestätigt",
    paidBody: "Ihre Zahlung über den Zahlungslink wurde erfolgreich geprüft. Ihre Bestellung ist bestätigt und wird für den Versand vorbereitet.",
    cancelledTitle: "Zahlungslink storniert",
    cancelledBody: "Diese Zahlungsanfrage wurde storniert. Bei Fragen kontaktieren Sie bitte info@3deureka.com.",
    orderReceivedSubject: (n) => `Bestellung ${n} eingegangen — Zahlungslink folgt (3DEureka)`,
    orderReceivedHeading: "Bestellung eingegangen — Zahlungslink in Vorbereitung",
    orderReceivedIntro: (n, amount) =>
      `Vielen Dank für Ihre Bestellung ${n} (${amount}). Ihre Bestellung ist reserviert (Status: Ausstehend), während unser Team Ihren persönlichen Zahlungslink erstellt.`,
    orderReceivedNote:
      "Es wurde noch kein Betrag abgebucht. Sobald Ihr Zahlungslink bereit ist, senden wir ihn zusammen mit Ihrer PDF-Rechnung an diese E-Mail-Adresse.",
    orderViewButton: "Bestellung ansehen",
    linkReadySubject: (n) => `Ihr Zahlungslink für Bestellung ${n} ist bereit (3DEureka)`,
    linkReadyHeading: "Ihr sicherer Zahlungslink ist bereit",
    linkReadyIntro: (n, amount) =>
      `Ihr persönlicher Zahlungslink für Bestellung ${n} (${amount}) liegt bereit. Nutzen Sie den Button unten für die sichere Zahlung.`,
    linkReadyPayButton: "Sicheren Zahlungslink öffnen",
    linkReadyReturnHint:
      "Bitte kehren Sie nach Abschluss der Zahlung auf Ihre Bestellseite zurück und klicken Sie auf „Ich habe bezahlt“. Der Versand erfolgt erst nach Zahlungsprüfung.",
    linkReadyPdfNote: "Ihre Proforma-Rechnung ist als PDF beigefügt.",
    signatureClosing: "Mit freundlichen Grüßen,",
    pdfTitle: "PROFORMA-RECHNUNG / ZAHLUNGSLINK",
    pdfSellerLabel: "Verkaeufer",
    pdfCustomerLabel: "Kunde / Lieferadresse",
    pdfOrderLabel: "Bestellnummer",
    pdfDateLabel: "Datum",
    pdfPaymentMethodLabel: "Zahlungsart",
    pdfItemCol: "Artikel",
    pdfQtyCol: "Menge",
    pdfTotalCol: "Betrag (EUR)",
    pdfSubtotalLabel: "Zwischensumme",
    pdfDiscountLabel: "Rabatt",
    pdfShippingLabel: "Versand",
    pdfFreeLabel: "Kostenlos",
    pdfTotalVatLabel: "Gesamtbetrag (inkl. 21% MwSt.)",
    pdfVatNote: "Alle Preise in EUR inkl. 21% MwSt. (BE1005815863).",
    pdfLinkLabel: "Sicherer Zahlungslink",
    pdfInstructionsLabel: "Zahlungshinweise",
  },
  fr: {
    methodTitle: "Lien de paiement sécurisé",
    methodDesc: "Commandez maintenant et recevez un lien de paiement sécurisé personnel par e-mail et sur votre page de commande (Visa, Mastercard, Apple Pay, Google Pay).",
    confirmedMethodLabel: "Lien de paiement sécurisé (vérifié par un opérateur)",
    pendingTitle: "Préparation de votre lien de paiement sécurisé",
    pendingBody: "Votre commande est enregistrée en attente de paiement. Notre équipe génère votre lien de paiement personnel et vous l'enverra sous peu par e-mail ainsi que sur cette page. L'expédition commence uniquement après vérification.",
    readyTitle: "Votre lien de paiement sécurisé est prêt",
    readyBody: "Cliquez sur le bouton ci-dessous pour régler le montant exact. Une fois le paiement effectué, revenez sur cette page et cliquez sur « J'ai payé » afin que notre équipe le vérifie.",
    payButton: "Payer en toute sécurité",
    guidanceTitle: "Avant de payer",
    guidancePoints: [
      "Pour un paiement par carte, appelez votre banque au préalable pour autoriser ce paiement.",
      "Si une première tentative échoue, ne réessayez pas avant la confirmation de votre banque.",
      "Privilégiez Apple Pay ou Google Pay plutôt que la saisie manuelle du numéro de carte.",
      "Réglez exactement le montant affiché sur votre commande.",
      "Revenez ensuite ici et cliquez sur « J'ai payé » — l'expédition démarre après vérification.",
    ],
    instructionsLabel: "Instructions complémentaires",
    reportButton: "J'ai payé",
    reportNotePlaceholder: "Note facultative (ex. heure du paiement)",
    reportSubmitting: "Envoi en cours...",
    reportError: "Impossible d'envoyer votre confirmation. Veuillez actualiser la page.",
    verifyingTitle: "Déclaration de paiement reçue — vérification en cours",
    verifyingBody: "Merci ! Nous avons bien reçu votre avis de paiement. Notre équipe vérifie la transaction manuellement. Vous recevrez un e-mail dès que le paiement sera confirmé.",
    paidTitle: "Paiement vérifié",
    paidBody: "Votre paiement par lien sécurisé a été confirmé par notre équipe. Votre commande est validée pour expédition.",
    cancelledTitle: "Lien de paiement annulé",
    cancelledBody: "Cette demande de paiement a été annulée. Contactez info@3deureka.com si besoin.",
    orderReceivedSubject: (n) => `Commande ${n} reçue — lien de paiement en préparation (3DEureka)`,
    orderReceivedHeading: "Commande reçue — lien de paiement bientôt disponible",
    orderReceivedIntro: (n, amount) =>
      `Merci pour votre commande ${n} (${amount}). Elle est enregistrée en attente pendant que notre équipe prépare votre lien de paiement sécurisé.`,
    orderReceivedNote:
      "Aucun montant n'a encore été débité. Dès que votre lien sera prêt, nous vous l'enverrons par e-mail avec votre facture PDF.",
    orderViewButton: "Voir ma commande",
    linkReadySubject: (n) => `Votre lien de paiement pour la commande ${n} est prêt (3DEureka)`,
    linkReadyHeading: "Votre lien de paiement sécurisé est prêt",
    linkReadyIntro: (n, amount) =>
      `Votre lien de paiement personnel pour la commande ${n} (${amount}) est prêt. Utilisez le bouton ci-dessous pour régler en toute sécurité.`,
    linkReadyPayButton: "Ouvrir le lien de paiement",
    linkReadyReturnHint:
      "Une fois le paiement effectué, revenez sur votre page de commande et cliquez sur « J'ai payé ». L'expédition démarre après vérification par notre équipe.",
    linkReadyPdfNote: "Votre facture proforma est jointe au format PDF.",
    signatureClosing: "Cordialement,",
    pdfTitle: "FACTURE PROFORMA / LIEN DE PAIEMENT",
    pdfSellerLabel: "Vendeur",
    pdfCustomerLabel: "Client / Livraison",
    pdfOrderLabel: "Numero de commande",
    pdfDateLabel: "Date",
    pdfPaymentMethodLabel: "Mode de paiement",
    pdfItemCol: "Article",
    pdfQtyCol: "Qte",
    pdfTotalCol: "Montant (EUR)",
    pdfSubtotalLabel: "Sous-total",
    pdfDiscountLabel: "Remise",
    pdfShippingLabel: "Livraison",
    pdfFreeLabel: "Gratuite",
    pdfTotalVatLabel: "Total TTC (TVA 21% incl.)",
    pdfVatNote: "Prix en EUR, TVA belge 21% incluse (BE1005815863).",
    pdfLinkLabel: "Lien de paiement securise",
    pdfInstructionsLabel: "Instructions de paiement",
  },
  it: {
    methodTitle: "Link di pagamento sicuro",
    methodDesc: "Effettua l'ordine ora e ricevi un link di pagamento sicuro personale via e-mail e nella pagina dell'ordine (Visa, Mastercard, Apple Pay, Google Pay).",
    confirmedMethodLabel: "Link di pagamento sicuro (verificato dall'operatore)",
    pendingTitle: "Preparazione del link di pagamento sicuro",
    pendingBody: "Il tuo ordine è stato ricevuto ed è in attesa di pagamento. Il nostro team sta generando il tuo link personale e lo invierà a breve via e-mail e su questa pagina. La spedizione parte solo dopo la verifica.",
    readyTitle: "Il tuo link di pagamento sicuro è pronto",
    readyBody: "Usa il pulsante qui sotto per pagare l'importo esatto. Dopo il pagamento torna su questa pagina e clicca su «Ho pagato» per avviare la verifica.",
    payButton: "Paga in sicurezza ora",
    guidanceTitle: "Prima di pagare",
    guidancePoints: [
      "Se paghi con carta, chiama prima la tua banca per autorizzare il pagamento.",
      "Se il primo tentativo non va a buon fine, non riprovare prima della conferma della banca.",
      "Se possibile, usa Apple Pay o Google Pay invece di inserire manualmente i dati della carta.",
      "Paga esattamente l'importo indicato nell'ordine.",
      "Dopo il pagamento torna qui e clicca su «Ho pagato» — la spedizione parte solo dopo la verifica.",
    ],
    instructionsLabel: "Istruzioni aggiuntive",
    reportButton: "Ho pagato",
    reportNotePlaceholder: "Nota facoltativa (es. orario del pagamento)",
    reportSubmitting: "Invio in corso...",
    reportError: "Impossibile inviare la segnalazione. Ricarica la pagina e riprova.",
    verifyingTitle: "Segnalazione ricevuta — verifica in corso",
    verifyingBody: "Grazie! Abbiamo ricevuto la tua segnalazione di pagamento. Il nostro team sta verificando la transazione manualmente. Riceverai un'e-mail di conferma a verifica completata.",
    paidTitle: "Pagamento verificato",
    paidBody: "Il tuo pagamento tramite link sicuro è stato confermato dal nostro team. L'ordine è pronto per la preparazione.",
    cancelledTitle: "Link di pagamento annullato",
    cancelledBody: "Questa richiesta di pagamento è stata annullata. Per assistenza scrivi a info@3deureka.com.",
    orderReceivedSubject: (n) => `Ordine ${n} ricevuto — link di pagamento in arrivo (3DEureka)`,
    orderReceivedHeading: "Ordine ricevuto — link di pagamento in preparazione",
    orderReceivedIntro: (n, amount) =>
      `Grazie per il tuo ordine ${n} (${amount}). L'ordine è registrato in attesa mentre il nostro team prepara il link di pagamento sicuro.`,
    orderReceivedNote:
      "Nessun importo è stato ancora addebitato. Appena il link sarà pronto lo invieremo via e-mail insieme alla fattura PDF.",
    orderViewButton: "Visualizza il tuo ordine",
    linkReadySubject: (n) => `Il tuo link di pagamento per l'ordine ${n} è pronto (3DEureka)`,
    linkReadyHeading: "Il tuo link di pagamento sicuro è pronto",
    linkReadyIntro: (n, amount) =>
      `Il link di pagamento personale per l'ordine ${n} (${amount}) è pronto. Usa il pulsante qui sotto per pagare in sicurezza.`,
    linkReadyPayButton: "Apri link di pagamento sicuro",
    linkReadyReturnHint:
      "Dopo aver pagato torna alla pagina dell'ordine e clicca su «Ho pagato». La spedizione parte solo dopo la verifica manuale.",
    linkReadyPdfNote: "La fattura proforma è allegata in formato PDF.",
    signatureClosing: "Cordiali saluti,",
    pdfTitle: "FATTURA PROFORMA / LINK DI PAGAMENTO",
    pdfSellerLabel: "Venditore",
    pdfCustomerLabel: "Cliente / Spedizione",
    pdfOrderLabel: "Numero ordine",
    pdfDateLabel: "Data",
    pdfPaymentMethodLabel: "Metodo di pagamento",
    pdfItemCol: "Articolo",
    pdfQtyCol: "Qta",
    pdfTotalCol: "Importo (EUR)",
    pdfSubtotalLabel: "Subtotale",
    pdfDiscountLabel: "Sconto",
    pdfShippingLabel: "Spedizione",
    pdfFreeLabel: "Gratuita",
    pdfTotalVatLabel: "Totale dovuto (IVA 21% incl.)",
    pdfVatNote: "Prezzi in EUR, IVA belga 21% inclusa (BE1005815863).",
    pdfLinkLabel: "Link di pagamento sicuro",
    pdfInstructionsLabel: "Istruzioni di pagamento",
  },
  es: {
    methodTitle: "Enlace de pago seguro",
    methodDesc: "Haz tu pedido ahora y recibe un enlace de pago seguro personal por correo y en tu página de pedido (Visa, Mastercard, Apple Pay, Google Pay).",
    confirmedMethodLabel: "Enlace de pago seguro (verificado por operador)",
    pendingTitle: "Preparando tu enlace de pago seguro",
    pendingBody: "Hemos recibido tu pedido y está pendiente de pago. Nuestro equipo está generando tu enlace personal y te lo enviará muy pronto por correo y en esta misma página. El envío comienza solo tras verificar el pago.",
    readyTitle: "Tu enlace de pago seguro está listo",
    readyBody: "Pulsa el botón de abajo para pagar el importe exacto. Después de pagar, vuelve a esta página y pulsa «Ya he pagado» para que nuestro equipo lo verifique.",
    payButton: "Pagar ahora de forma segura",
    guidanceTitle: "Antes de pagar",
    guidancePoints: [
      "Si pagas con tarjeta, llama antes a tu banco para autorizar este pago.",
      "Si el primer intento falla, no lo repitas hasta que tu banco lo confirme.",
      "Siempre que esté disponible, usa Apple Pay o Google Pay en lugar de teclear los datos de la tarjeta.",
      "Paga el importe exacto indicado en el pedido.",
      "Al terminar, vuelve aquí y pulsa «Ya he pagado» — el envío comienza tras la verificación.",
    ],
    instructionsLabel: "Instrucciones adicionales",
    reportButton: "Ya he pagado",
    reportNotePlaceholder: "Nota opcional (ej. hora del pago)",
    reportSubmitting: "Enviando aviso...",
    reportError: "No se pudo enviar tu aviso de pago. Recarga la página e inténtalo de nuevo.",
    verifyingTitle: "Aviso recibido — verificando pago",
    verifyingBody: "¡Gracias! Hemos recibido tu aviso de pago. Nuestro equipo está verificando la operación manualmente. Recibirás un correo de confirmación en cuanto quede validado.",
    paidTitle: "Pago verificado",
    paidBody: "Nuestro equipo ha verificado tu pago mediante enlace seguro. Tu pedido está confirmado para envío.",
    cancelledTitle: "Enlace de pago cancelado",
    cancelledBody: "Esta solicitud de pago ha sido cancelada. Si necesitas ayuda escribe a info@3deureka.com.",
    orderReceivedSubject: (n) => `Pedido ${n} recibido — enlace de pago en camino (3DEureka)`,
    orderReceivedHeading: "Pedido recibido — enlace de pago en preparación",
    orderReceivedIntro: (n, amount) =>
      `Gracias por tu pedido ${n} (${amount}). Tu pedido queda registrado en estado Pendiente mientras nuestro equipo prepara tu enlace de pago seguro.`,
    orderReceivedNote:
      "Todavía no se ha realizado ningún cobro. En cuanto el enlace esté listo, te lo enviaremos por correo junto con tu factura PDF.",
    orderViewButton: "Ver mi pedido",
    linkReadySubject: (n) => `Tu enlace de pago para el pedido ${n} está listo (3DEureka)`,
    linkReadyHeading: "Tu enlace de pago seguro está listo",
    linkReadyIntro: (n, amount) =>
      `Tu enlace de pago personal para el pedido ${n} (${amount}) ya está listo. Usa el botón de abajo para completar el pago de forma segura.`,
    linkReadyPayButton: "Abrir enlace de pago seguro",
    linkReadyReturnHint:
      "Al completar el pago, vuelve a la página de tu pedido y pulsa «Ya he pagado». El envío comienza únicamente tras nuestra verificación.",
    linkReadyPdfNote: "Adjuntamos tu factura proforma en PDF.",
    signatureClosing: "Un saludo cordial,",
    pdfTitle: "FACTURA PROFORMA / ENLACE DE PAGO",
    pdfSellerLabel: "Vendedor",
    pdfCustomerLabel: "Cliente / Envio",
    pdfOrderLabel: "Numero de pedido",
    pdfDateLabel: "Fecha",
    pdfPaymentMethodLabel: "Metodo de pago",
    pdfItemCol: "Producto",
    pdfQtyCol: "Cant.",
    pdfTotalCol: "Importe (EUR)",
    pdfSubtotalLabel: "Subtotal",
    pdfDiscountLabel: "Descuento",
    pdfShippingLabel: "Envio",
    pdfFreeLabel: "Gratis",
    pdfTotalVatLabel: "Total a pagar (IVA 21% incl.)",
    pdfVatNote: "Precios en EUR, IVA belga 21% incluido (BE1005815863).",
    pdfLinkLabel: "Enlace de pago seguro",
    pdfInstructionsLabel: "Instrucciones de pago",
  },
  nl: {
    methodTitle: "Veilige betaallink",
    methodDesc: "Plaats nu uw bestelling en ontvang een persoonlijke veilige betaallink per e-mail en op uw bestelpagina (Visa, Mastercard, Apple Pay, Google Pay).",
    confirmedMethodLabel: "Veilige betaallink (gecontroleerd door medewerker)",
    pendingTitle: "Uw veilige betaallink wordt voorbereid",
    pendingBody: "Uw bestelling is ontvangen en wacht op betaling. Ons team maakt uw persoonlijke betaallink aan en stuurt deze binnenkort per e-mail en op deze pagina. Verzending start pas na controle van de betaling.",
    readyTitle: "Uw veilige betaallink staat klaar",
    readyBody: "Gebruik de knop hieronder om het exacte bedrag veilig te betalen. Keer daarna terug naar deze pagina en klik op «Ik heb betaald» zodat ons team de betaling kan controleren.",
    payButton: "Nu veilig betalen",
    guidanceTitle: "Belangrijk vóór u betaalt",
    guidancePoints: [
      "Bel bij kaartbetaling vooraf uw bank om deze internationale betaling vrij te geven.",
      "Als een eerste poging wordt geweigerd, probeer het dan niet opnieuw vóór uw bank bevestigt.",
      "Gebruik indien mogelijk Apple Pay of Google Pay in plaats van handmatig uw kaartnummer in te voeren.",
      "Betaal exact het bedrag dat op uw bestelling staat.",
      "Keer na betaling terug en klik op «Ik heb betaald» — verzending start pas na verificatie.",
    ],
    instructionsLabel: "Aanvullende betaalinstructies",
    reportButton: "Ik heb betaald",
    reportNotePlaceholder: "Optionele notitie (bijv. tijdstip van betaling)",
    reportSubmitting: "Melding versturen...",
    reportError: "Kon uw betaalmelding niet verzenden. Vernieuw de pagina en probeer opnieuw.",
    verifyingTitle: "Betaalmelding ontvangen — controle loopt",
    verifyingBody: "Bedankt! Wij hebben uw melding ontvangen. Ons team controleert de betaling handmatig. Zodra deze is goedgekeurd ontvangt u een bevestigingsmail.",
    paidTitle: "Betaling geverifieerd",
    paidBody: "Uw betaling via de veilige betaallink is bevestigd door ons team. Uw bestelling wordt klaargemaakt voor verzending.",
    cancelledTitle: "Betaallink geannuleerd",
    cancelledBody: "Dit betaalverzoek is geannuleerd. Neem bij vragen contact op via info@3deureka.com.",
    orderReceivedSubject: (n) => `Bestelling ${n} ontvangen — betaallink onderweg (3DEureka)`,
    orderReceivedHeading: "Bestelling ontvangen — betaallink wordt voorbereid",
    orderReceivedIntro: (n, amount) =>
      `Bedankt voor uw bestelling ${n} (${amount}). Uw bestelling staat gereserveerd (In afwachting) terwijl ons team uw persoonlijke veilige betaallink aanmaakt.`,
    orderReceivedNote:
      "Er is nog niets afgeschreven. Zodra uw betaallink klaar is, sturen wij deze met uw PDF-factuur naar dit e-mailadres.",
    orderViewButton: "Bekijk uw bestelling",
    linkReadySubject: (n) => `Uw betaallink voor bestelling ${n} staat klaar (3DEureka)`,
    linkReadyHeading: "Uw veilige betaallink staat klaar",
    linkReadyIntro: (n, amount) =>
      `Uw persoonlijke betaallink voor bestelling ${n} (${amount}) staat klaar. Gebruik de knop hieronder om veilig te betalen.`,
    linkReadyPayButton: "Veilige betaallink openen",
    linkReadyReturnHint:
      "Keer na betaling terug naar uw bestelpagina en klik op «Ik heb betaald». Verzending start pas nadat ons team de betaling heeft geverifieerd.",
    linkReadyPdfNote: "Uw proforma-factuur is bijgevoegd als PDF.",
    signatureClosing: "Met vriendelijke groet,",
    pdfTitle: "PROFORMA FACTUUR / BETAALLINK",
    pdfSellerLabel: "Verkoper",
    pdfCustomerLabel: "Klant / Leveradres",
    pdfOrderLabel: "Bestelnummer",
    pdfDateLabel: "Datum",
    pdfPaymentMethodLabel: "Betaalmethode",
    pdfItemCol: "Artikel",
    pdfQtyCol: "Aantal",
    pdfTotalCol: "Bedrag (EUR)",
    pdfSubtotalLabel: "Subtotaal",
    pdfDiscountLabel: "Korting",
    pdfShippingLabel: "Verzending",
    pdfFreeLabel: "Gratis",
    pdfTotalVatLabel: "Totaal te voldoen (incl. 21% BTW)",
    pdfVatNote: "Alle prijzen in EUR, incl. 21% Belgische BTW (BE1005815863).",
    pdfLinkLabel: "Veilige betaallink",
    pdfInstructionsLabel: "Betaalinstructies",
  },
}

export function getPaymentLinkCopy(locale: Locale): PaymentLinkCopy {
  return COPY[locale] ?? COPY.en
}

export function formatEurLocale(cents: number, locale: Locale): string {
  const map: Record<Locale, string> = {
    en: "en-IE",
    de: "de-DE",
    fr: "fr-FR",
    it: "it-IT",
    es: "es-ES",
    nl: "nl-NL",
  }
  return new Intl.NumberFormat(map[locale] ?? "en-IE", {
    style: "currency",
    currency: "EUR",
  }).format(cents / 100)
}
