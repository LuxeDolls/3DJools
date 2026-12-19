import {
  isPaymentLinkEnabled,
  listPaymentLinkRequests,
} from "@/lib/payments/payment-link"
import { getPaymentBotConfig } from "@/lib/payments/payment-link-telegram"
import { PaymentLinksManager } from "@/components/admin/payment-links-manager"

export const dynamic = "force-dynamic"

export default async function AdminPaymentLinksPage() {
  const [enabled, rows] = await Promise.all([
    isPaymentLinkEnabled(),
    listPaymentLinkRequests(),
  ])
  const botCfg = getPaymentBotConfig()

  const serialized = rows.map(({ request, order }) => ({
    id: request.id,
    orderId: request.orderId,
    orderNumber: request.orderNumber,
    lang: request.lang,
    customerName: request.customerName,
    customerEmail: request.customerEmail,
    customerPhone: request.customerPhone,
    amountCents: request.amountCents,
    currency: request.currency,
    status: request.status,
    paymentLinkUrl: request.paymentLinkUrl,
    paymentInstructions: request.paymentInstructions,
    adminNotes: request.adminNotes,
    customerNote: request.customerNote,
    detailsSentAt: request.detailsSentAt?.toISOString() ?? null,
    detailsSentCount: request.detailsSentCount,
    customerReportedPaidAt: request.customerReportedPaidAt?.toISOString() ?? null,
    paidAt: request.paidAt?.toISOString() ?? null,
    createdAt: request.createdAt.toISOString(),
    history: request.history ?? [],
    order: order
      ? {
          status: order.status,
          shippingAddress: [
            order.shippingAddress1,
            order.shippingAddress2,
            [order.shippingPostalCode, order.shippingCity].filter(Boolean).join(" "),
            order.shippingCountry,
          ]
            .filter(Boolean)
            .join(", "),
          items: order.items.map((item) => ({
            id: item.id,
            productName: item.productName,
            brandName: item.brandName,
            quantity: item.quantity,
            lineTotalCents: item.lineTotalCents,
          })),
        }
      : null,
  }))

  return (
    <PaymentLinksManager
      initialEnabled={enabled}
      initialRows={serialized}
      botStatus={{
        hasToken: Boolean(botCfg.token),
        chatCount: botCfg.chatIds.length,
        operatorCount: botCfg.operatorIds.length,
        hasWebhookSecret: Boolean(botCfg.webhookSecret),
        hasOpenSecret: Boolean(
          process.env.PAYMENT_LINK_OPEN_SECRET?.trim() || process.env.BETTER_AUTH_SECRET?.trim(),
        ),
        webhookUrl: botCfg.webhookUrl,
      }}
    />
  )
}
