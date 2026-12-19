"use server"

import { headers } from "next/headers"
import { revalidatePath } from "next/cache"
import { auth } from "@/lib/auth"
import { isAdmin } from "@/lib/admin-auth"
import { extractClientRequestMeta } from "@/lib/security/blocked-customers"
import {
  reportPaymentLinkPaid,
  savePaymentLinkAdminNotes,
  sendPaymentLink,
  setPaymentLinkEnabled,
  updatePaymentLinkStatus,
} from "@/lib/payments/payment-link"
import { testPaymentLinkBot } from "@/lib/payments/payment-link-telegram"
import type { PaymentLinkStatus } from "@/lib/db/schema"

export async function submitPaymentLinkPaidAction(
  orderNumber: string,
  customerNote?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const hdrs = await headers()
  const session = await auth.api.getSession({ headers: hdrs }).catch(() => null)
  const clientMeta = extractClientRequestMeta(hdrs)

  const res = await reportPaymentLinkPaid({
    orderNumber,
    customerNote,
    sessionUserId: session?.user?.id ?? null,
    clientIp: clientMeta.ip ?? null,
  })
  if (res.ok) {
    revalidatePath(`/en/order/${orderNumber}`)
    revalidatePath(`/de/order/${orderNumber}`)
    revalidatePath(`/fr/order/${orderNumber}`)
    revalidatePath(`/it/order/${orderNumber}`)
    revalidatePath(`/es/order/${orderNumber}`)
    revalidatePath(`/nl/order/${orderNumber}`)
    revalidatePath("/admin/payment-links")
  }
  return res
}

export async function adminSendPaymentLinkAction(input: {
  requestId: string
  paymentLinkUrl: string
  paymentInstructions?: string
  adminNotes?: string
  forceResend?: boolean
}) {
  if (!(await isAdmin())) return { ok: false as const, error: "Unauthorized" }
  const res = await sendPaymentLink({
    requestId: input.requestId,
    paymentLinkUrl: input.paymentLinkUrl,
    paymentInstructions: input.paymentInstructions,
    adminNotes: input.adminNotes,
    forceResend: input.forceResend ?? true,
    actor: "admin",
  })
  if (res.ok) {
    revalidatePath("/admin/payment-links")
  }
  return res
}

export async function adminUpdatePaymentLinkStatusAction(input: {
  requestId: string
  status: PaymentLinkStatus
  syncOrderStatus: boolean
  adminNotes?: string
}) {
  if (!(await isAdmin())) return { ok: false as const, error: "Unauthorized" }
  const res = await updatePaymentLinkStatus({
    requestId: input.requestId,
    status: input.status,
    syncOrderStatus: input.syncOrderStatus,
    adminNotes: input.adminNotes,
    actor: "admin",
  })
  if (res.ok) {
    revalidatePath("/admin/payment-links")
    revalidatePath("/admin/orders")
  }
  return res
}

export async function adminSavePaymentLinkNotesAction(requestId: string, adminNotes: string) {
  if (!(await isAdmin())) return { ok: false as const, error: "Unauthorized" }
  const res = await savePaymentLinkAdminNotes(requestId, adminNotes)
  if (res.ok) {
    revalidatePath("/admin/payment-links")
  }
  return res
}

export async function adminTogglePaymentLinkEnabledAction(enabled: boolean) {
  if (!(await isAdmin())) return { ok: false as const, error: "Unauthorized" }
  await setPaymentLinkEnabled(enabled)
  revalidatePath("/admin/payment-links")
  return { ok: true as const, enabled }
}

export async function adminTestPaymentLinkBotAction() {
  if (!(await isAdmin())) return { ok: false as const, error: "Unauthorized" }
  const result = await testPaymentLinkBot()
  return { ok: true as const, result }
}
