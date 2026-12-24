import "server-only"

import { COMPANY, companyFullAddress } from "@/lib/company"
import type { Locale } from "@/lib/i18n/config"
import { getPaymentLinkCopy } from "@/lib/i18n/payment-link"
import type { OrderWithItems } from "@/lib/orders/queries"

/**
 * Generates a compact, standards-compliant PDF 1.4 proforma invoice in EUR
 * with Belgian EU seller details (AIREF SOLUTIONS CommV, BE1005815863) and
 * the signed store tracking URL (never the raw Stripe URL).
 */
function toPdfText(input: string): string {
  // Normalize diacritics to clean ASCII so built-in Helvetica renders reliably everywhere.
  const normalized = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/€/g, "EUR ")
    .replace(/[–—]/g, "-")
    .replace(/[“”«»]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  return normalized.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)")
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = text.replace(/\r/g, "").trim()
  if (!clean) return []
  const out: string[] = []
  for (const para of clean.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean)
    let line = ""
    for (const word of words) {
      if (!line) {
        if (word.length > maxChars) {
          for (let i = 0; i < word.length; i += maxChars) {
            out.push(word.slice(i, i + maxChars))
          }
        } else {
          line = word
        }
      } else if (line.length + 1 + word.length <= maxChars) {
        line += " " + word
      } else {
        out.push(line)
        if (word.length > maxChars) {
          for (let i = 0; i < word.length; i += maxChars) {
            out.push(word.slice(i, i + maxChars))
          }
          line = ""
        } else {
          line = word
        }
      }
    }
    if (line) out.push(line)
  }
  return out
}

function eurAscii(cents: number): string {
  return `EUR ${(cents / 100).toFixed(2)}`
}

export function generatePaymentLinkInvoicePdf(params: {
  order: OrderWithItems
  locale: Locale
  trackingUrl: string
  paymentInstructions?: string | null
  discountCents?: number
}): Buffer {
  const { order, locale, trackingUrl, paymentInstructions, discountCents = 0 } = params
  const copy = getPaymentLinkCopy(locale)

  const cmds: string[] = []
  let y = 800
  const left = 48
  const right = 547

  const drawText = (x: number, yPos: number, size: number, text: string, bold = false) => {
    const font = bold ? "F2" : "F1"
    cmds.push(`BT /${font} ${size} Tf 1 0 0 1 ${x} ${yPos} Tm (${toPdfText(text)}) Tj ET`)
  }
  const drawRule = (yPos: number) => {
    cmds.push(`0.82 0.84 0.87 RG 0.7 w ${left} ${yPos} m ${right} ${yPos} l S 0 0 0 RG`)
  }

  // Header
  drawText(left, y, 18, COMPANY.tradingName, true)
  drawText(left, y - 18, 10, copy.pdfTitle, true)
  y -= 42
  drawRule(y)
  y -= 18

  // Seller & Customer blocks
  const blockTop = y
  drawText(left, blockTop, 9, copy.pdfSellerLabel.toUpperCase(), true)
  drawText(left, blockTop - 13, 9, `${COMPANY.legalName} CommV (${COMPANY.tradingName})`)
  drawText(left, blockTop - 25, 9, companyFullAddress)
  drawText(left, blockTop - 37, 9, `KBO / BCE: ${COMPANY.companyNumber} | VAT: ${COMPANY.vat}`)
  drawText(left, blockTop - 49, 9, `${COMPANY.email} | ${COMPANY.url}`)

  const col2 = 320
  drawText(col2, blockTop, 9, copy.pdfCustomerLabel.toUpperCase(), true)
  const customerLines = [
    order.shippingName || order.email,
    order.shippingAddress1,
    order.shippingAddress2,
    [order.shippingPostalCode, order.shippingCity].filter(Boolean).join(" "),
    order.shippingCountry,
    order.email,
  ].filter(Boolean) as string[]
  customerLines.slice(0, 5).forEach((line, idx) => {
    drawText(col2, blockTop - 13 - idx * 12, 9, line)
  })

  y = blockTop - 78
  drawRule(y)
  y -= 18

  // Order meta
  const dateStr = order.createdAt.toISOString().slice(0, 10)
  drawText(left, y, 9, `${copy.pdfOrderLabel}: ${order.orderNumber}`, true)
  drawText(260, y, 9, `${copy.pdfDateLabel}: ${dateStr}`)
  drawText(395, y, 9, `${copy.pdfPaymentMethodLabel}: ${copy.methodTitle}`)
  y -= 20
  drawRule(y)
  y -= 18

  // Table header
  drawText(left, y, 9, copy.pdfItemCol.toUpperCase(), true)
  drawText(415, y, 9, copy.pdfQtyCol.toUpperCase(), true)
  drawText(465, y, 9, copy.pdfTotalCol.toUpperCase(), true)
  y -= 10
  drawRule(y)
  y -= 16

  for (const item of order.items) {
    const nameLines = wrapText(item.productName, 58).slice(0, 2)
    nameLines.forEach((nl, i) => {
      drawText(left, y - i * 12, 9, nl)
    })
    drawText(420, y, 9, String(item.quantity))
    drawText(465, y, 9, eurAscii(item.lineTotalCents))
    y -= Math.max(18, nameLines.length * 13 + 6)
    if (y < 220) break
  }

  drawRule(y + 4)
  y -= 16

  // Totals
  drawText(340, y, 9, copy.pdfSubtotalLabel)
  drawText(465, y, 9, eurAscii(order.subtotalCents))
  y -= 14

  if (discountCents > 0) {
    drawText(340, y, 9, copy.pdfDiscountLabel)
    drawText(465, y, 9, `-${eurAscii(discountCents)}`)
    y -= 14
  }

  drawText(340, y, 9, copy.pdfShippingLabel)
  drawText(465, y, 9, order.shippingCents === 0 ? copy.pdfFreeLabel : eurAscii(order.shippingCents))
  y -= 16

  drawText(340, y, 11, copy.pdfTotalVatLabel, true)
  drawText(465, y, 11, eurAscii(order.totalCents), true)
  y -= 16
  drawText(left, y, 8, copy.pdfVatNote)
  y -= 24

  // Original payment URL, sent only in the customer email and this attached invoice.
  drawRule(y)
  y -= 18
  drawText(left, y, 10, copy.pdfLinkLabel, true)
  y -= 14
  for (const urlLine of wrapText(trackingUrl, 84)) {
    drawText(left, y, 8.5, urlLine)
    y -= 12
  }

  if (paymentInstructions?.trim()) {
    y -= 10
    drawText(left, y, 10, copy.pdfInstructionsLabel, true)
    y -= 14
    for (const line of wrapText(paymentInstructions, 84).slice(0, 6)) {
      drawText(left, y, 8.5, line)
      y -= 12
    }
  }

  // Guidance bullet points
  y -= 10
  drawText(left, y, 9, copy.guidanceTitle, true)
  y -= 13
  for (const pt of copy.guidancePoints) {
    for (const line of wrapText(`- ${pt}`, 86)) {
      if (y < 52) break
      drawText(left, y, 8, line)
      y -= 11
    }
  }

  const streamContent = cmds.join("\n")
  const streamLen = Buffer.byteLength(streamContent, "utf8")

  const objects: string[] = [
    "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
    "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
    "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj\n",
    "4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
    "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj\n",
    `6 0 obj << /Length ${streamLen} >> stream\n${streamContent}\nendstream endobj\n`,
  ]

  let pdf = "%PDF-1.4\n"
  const offsets: number[] = [0]
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"))
    pdf += obj
  }
  const xrefOffset = Buffer.byteLength(pdf, "utf8")
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`
  }
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  return Buffer.from(pdf, "utf8")
}
