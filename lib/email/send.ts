import "server-only"

import nodemailer from "nodemailer"
import { renderEmail } from "@/lib/email/layout"

export type EmailAttachment = {
  filename: string
  content: Buffer | string
  contentType?: string
}

type SendEmailInput = {
  to: string
  subject: string
  html: string
  text: string
  replyTo?: string
  bcc?: string
  attachments?: EmailAttachment[]
}

export type SendResult = { sent: boolean; skipped?: boolean; error?: string }

function withStoreLayout(html: string): string {
  if (html.includes("data-dnd-email")) return html
  return renderEmail({ preheader: "3DEureka", body: html })
}

const mailbox = "info@3deureka.com"
const configuredUser = process.env.ZOHO_SMTP_USER?.trim()
const smtpUser = configuredUser?.toLowerCase().endsWith("@3deureka.com") ? configuredUser : mailbox
const smtpHost = process.env.ZOHO_SMTP_HOST ?? "smtp.zoho.eu"
const smtpPort = Number(process.env.ZOHO_SMTP_PORT ?? "465")
const smtpPassword = process.env.ZOHO_3DEUREKA_PASSWORD?.trim() || process.env.ZOHO_SMTP_PASSWORD?.trim()

const transporter = nodemailer.createTransport({
  host: smtpHost,
  port: smtpPort,
  secure: smtpPort === 465,
  auth: {
    user: smtpUser,
    pass: smtpPassword,
  },
  connectionTimeout: 10_000,
  socketTimeout: 20_000,
})

export async function sendEmail({
  to,
  subject,
  html,
  text,
  replyTo,
  bcc,
  attachments,
}: SendEmailInput): Promise<SendResult> {
  if (!smtpPassword) {
    console.error("[v0] Email skipped because ZOHO_SMTP_PASSWORD is not configured")
    return { sent: false, skipped: true }
  }

  try {
    await transporter.sendMail({
      from: `3DEureka <${smtpUser}>`,
      to,
      bcc,
      replyTo,
      subject,
      html: withStoreLayout(html),
      text,
      attachments,
    })

    return { sent: true }
  } catch (err) {
    console.error("[v0] Zoho SMTP send failed:", err)
    return { sent: false, error: err instanceof Error ? err.message : "Unknown error" }
  }
}
