import type { Locale } from "@/lib/i18n/config"

export const WHOP_PROVIDER_DETAILS = {
  legalName: "Whop, Inc.",
  jurisdiction: "Delaware, United States",
  address: "300 Kent Ave #401, Brooklyn, NY 11249, United States",
  website: "https://whop.com",
  supportEmail: "support@whop.com",
  merchantTitle: "3DEureka",
  merchantUrl: "https://whop.com/3deureka",
  merchantRoute: "3deureka",
  businessId: "biz_GlwxYKXOsfBmrY",
  storeWebsite: "https://3deureka.com",
} as const

export type WhopPolicyCopy = {
  heading: string
  intro: string
  statementNote: string
  labels: {
    provider: string
    address: string
    website: string
    supportEmail: string
    merchantProfile: string
    businessId: string
    storeWebsite: string
  }
}

export const WHOP_PAYMENT_POLICY: Record<Locale, WhopPolicyCopy> = {
  en: {
    heading: "Whop payment gateway & provider details",
    intro:
      "The Whop checkout gateway (whop.com) belongs to our authorized payment provider, Whop, Inc. Online card and wallet payments placed on 3DEureka are processed through our verified Whop merchant account (3DEureka). Your payment details are encrypted and handled directly by Whop, Inc. and its regulated banking partners — 3DEureka never receives or stores your card number.",
    statementNote:
      "Depending on your card issuer, Whop or 3DEureka may appear on your bank or card statement. AIREF SOLUTIONS CommV (3DEureka) remains the seller of record responsible for order fulfilment, warranty, and returns.",
    labels: {
      provider: "Payment provider",
      address: "Registered office",
      website: "Provider website",
      supportEmail: "Provider support",
      merchantProfile: "Verified merchant profile",
      businessId: "Whop business ID",
      storeWebsite: "Linked store website",
    },
  },
  de: {
    heading: "Whop-Zahlungsgateway & Angaben zum Zahlungsanbieter",
    intro:
      "Das Whop-Zahlungsgateway (whop.com) gehört unserem autorisierten Zahlungsanbieter Whop, Inc. Online-Karten- und Wallet-Zahlungen auf 3DEureka werden über unser verifiziertes Whop-Händlerkonto (3DEureka) abgewickelt. Ihre Zahlungsdaten werden verschlüsselt direkt von Whop, Inc. und seinen regulierten Bankpartnern verarbeitet — 3DEureka erhält oder speichert niemals Ihre Kartennummer.",
    statementNote:
      "Je nach Kartenaussteller kann auf Ihrem Konto- oder Kreditkartenauszug „Whop“ oder „3DEureka“ erscheinen. AIREF SOLUTIONS CommV (3DEureka) bleibt Ihr Vertragspartner für Versand, Garantie und Rückgaben.",
    labels: {
      provider: "Zahlungsanbieter",
      address: "Unternehmenssitz",
      website: "Website des Anbieters",
      supportEmail: "Support des Anbieters",
      merchantProfile: "Verifiziertes Händlerprofil",
      businessId: "Whop-Unternehmens-ID",
      storeWebsite: "Verknüpfte Shop-Website",
    },
  },
  fr: {
    heading: "Passerelle de paiement Whop et coordonnées du prestataire",
    intro:
      "La passerelle de paiement Whop (whop.com) appartient à notre prestataire de paiement agréé, Whop, Inc. Les paiements en ligne par carte et portefeuille numérique effectués sur 3DEureka sont traités via notre compte marchand Whop vérifié (3DEureka). Vos données bancaires sont chiffrées et traitées directement par Whop, Inc. et ses partenaires bancaires réglementés — 3DEureka n'a jamais accès à votre numéro de carte et ne le stocke pas.",
    statementNote:
      "Selon votre banque, la mention « Whop » ou « 3DEureka » peut apparaître sur votre relevé bancaire. AIREF SOLUTIONS CommV (3DEureka) demeure le vendeur responsable de l'expédition, de la garantie et des retours.",
    labels: {
      provider: "Prestataire de paiement",
      address: "Siège social",
      website: "Site du prestataire",
      supportEmail: "Support du prestataire",
      merchantProfile: "Profil marchand vérifié",
      businessId: "Identifiant marchand Whop",
      storeWebsite: "Site marchand associé",
    },
  },
  it: {
    heading: "Gateway di pagamento Whop e dati del fornitore",
    intro:
      "Il gateway di pagamento Whop (whop.com) appartiene al nostro fornitore di servizi di pagamento autorizzato, Whop, Inc. I pagamenti online con carta e wallet su 3DEureka vengono elaborati tramite il nostro account commerciante Whop verificato (3DEureka). I dati della carta sono crittografati e gestiti direttamente da Whop, Inc. e dai suoi partner bancari regolamentati — 3DEureka non riceve né memorizza mai il numero della tua carta.",
    statementNote:
      "A seconda dell'emittente della carta, sull'estratto conto può comparire «Whop» o «3DEureka». AIREF SOLUTIONS CommV (3DEureka) resta il venditore responsabile di spedizione, garanzia e resi.",
    labels: {
      provider: "Fornitore di pagamenti",
      address: "Sede legale",
      website: "Sito del fornitore",
      supportEmail: "Assistenza fornitore",
      merchantProfile: "Profilo commerciante verificato",
      businessId: "ID azienda Whop",
      storeWebsite: "Sito negozio collegato",
    },
  },
  es: {
    heading: "Pasarela de pago Whop y datos del proveedor",
    intro:
      "La pasarela de pago Whop (whop.com) pertenece a nuestro proveedor de pagos autorizado, Whop, Inc. Los pagos en línea con tarjeta y monedero digital en 3DEureka se procesan a través de nuestra cuenta de comercio verificada en Whop (3DEureka). Tus datos de pago se cifran y gestionan directamente por Whop, Inc. y sus entidades bancarias asociadas — 3DEureka nunca recibe ni almacena el número de tu tarjeta.",
    statementNote:
      "Según tu entidad emisora, en tu extracto bancario puede aparecer «Whop» o «3DEureka». AIREF SOLUTIONS CommV (3DEureka) sigue siendo el vendedor responsable del envío, la garantía y las devoluciones.",
    labels: {
      provider: "Proveedor de pagos",
      address: "Domicilio social",
      website: "Sitio web del proveedor",
      supportEmail: "Soporte del proveedor",
      merchantProfile: "Perfil de comercio verificado",
      businessId: "ID de empresa en Whop",
      storeWebsite: "Sitio web de la tienda",
    },
  },
  nl: {
    heading: "Whop-betaalgateway & gegevens van de betaalprovider",
    intro:
      "De betaalgateway van Whop (whop.com) behoort toe aan onze erkende betaalprovider, Whop, Inc. Online kaart- en walletbetalingen op 3DEureka worden verwerkt via ons geverifieerde Whop-handelaarsaccount (3DEureka). Uw betaalgegevens worden versleuteld en rechtstreeks verwerkt door Whop, Inc. en haar gereguleerde bankpartners — 3DEureka ziet of bewaart uw kaartnummer nooit.",
    statementNote:
      "Afhankelijk van uw bank kan 'Whop' of '3DEureka' op uw bank- of kaartafschrift verschijnen. AIREF SOLUTIONS CommV (3DEureka) blijft de verkoper die verantwoordelijk is voor levering, garantie en retouren.",
    labels: {
      provider: "Betaalprovider",
      address: "Statutaire zetel",
      website: "Website van de provider",
      supportEmail: "Ondersteuning van de provider",
      merchantProfile: "Geverifieerd handelaarsprofiel",
      businessId: "Whop-bedrijfs-ID",
      storeWebsite: "Gekoppelde webshop",
    },
  },
}
