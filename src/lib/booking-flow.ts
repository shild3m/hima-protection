/**
 * Pure booking/payment flow rules.
 *
 * Kept framework-free so the same rules are used by the server actions and the
 * admin UI, and can be exercised directly in tests.
 */

/** Invoice statuses that still represent money owed / a live document. */
export const LIVE_INVOICE_STATUSES = ['draft', 'issued', 'partially_paid', 'paid'] as const

export type LiveInvoiceStatus = (typeof LIVE_INVOICE_STATUSES)[number]

export interface InvoiceLike {
  status: string
  total: number
  paid_amount: number
  created_at?: string | null
}

export function isLiveInvoiceStatus(status: string | null | undefined): status is LiveInvoiceStatus {
  return !!status && (LIVE_INVOICE_STATUSES as readonly string[]).includes(status)
}

/**
 * Pick the invoice that should drive the booking UI: the newest live invoice,
 * otherwise the newest invoice of any status (refunded/cancelled history).
 */
export function pickLiveInvoice<T extends InvoiceLike>(invoices: T[] | null | undefined): T | null {
  if (!invoices || invoices.length === 0) return null
  const sorted = [...invoices].sort((a, b) =>
    String(b.created_at || '').localeCompare(String(a.created_at || '')),
  )
  return sorted.find((invoice) => isLiveInvoiceStatus(invoice.status)) || sorted[0] || null
}

export function isFullyPaid(invoice: Pick<InvoiceLike, 'total' | 'paid_amount'>): boolean {
  return Number(invoice.paid_amount) >= Number(invoice.total)
}

export type BookingFlowDecision =
  | { type: 'apply_status' }
  | { type: 'complete_prompt' }
  | { type: 'invoice_prompt'; mode: 'new_to_progress' | 'completed' }
  | { type: 'payment_prompt'; completeAfterPayment: boolean }

/**
 * Decide what the admin UI should ask before a status change.
 *
 * - Moving to `in_progress` is a pre-service step: a live invoice is edited in
 *   place, and no live invoice falls back to the normal payment prompt so a new
 *   invoice can be created (including after a refund/cancel).
 * - Moving to `completed` asks for the remaining balance, then the completion
 *   warranty prompt, unless the live invoice is already fully paid.
 */
export function decideBookingFlow(input: {
  targetStatus: string
  linkedInvoice: InvoiceLike | null | undefined
}): BookingFlowDecision {
  const live = input.linkedInvoice && isLiveInvoiceStatus(input.linkedInvoice.status)
    ? input.linkedInvoice
    : null

  if (input.targetStatus === 'in_progress') {
    return live
      ? { type: 'invoice_prompt', mode: 'new_to_progress' }
      : { type: 'payment_prompt', completeAfterPayment: false }
  }

  if (input.targetStatus === 'completed') {
    if (!live) return { type: 'payment_prompt', completeAfterPayment: true }
    if (isFullyPaid(live)) return { type: 'complete_prompt' }
    return { type: 'invoice_prompt', mode: 'completed' }
  }

  return { type: 'apply_status' }
}

/** All booking statuses, in display order. */
export const BOOKING_STATUSES = ['new', 'contacted', 'in_progress', 'completed', 'cancelled'] as const

export type BookingStatus = (typeof BOOKING_STATUSES)[number]

/**
 * Statuses a booking may move to: any status except the current one.
 *
 * The list used to follow a strict forward-only path, so the dropdown kept
 * shrinking while the booking progressed (and locked completely once the
 * booking completed). Everyday corrections, like moving a booking back a
 * step, cancelling it from service or reopening it, are allowed instead.
 * The admin dropdown and the server action both read this rule, so the two
 * can never disagree.
 */
export function availableBookingStatuses(status: string, _isSuperAdmin = false): string[] {
  if (!(BOOKING_STATUSES as readonly string[]).includes(status)) return []
  return BOOKING_STATUSES.filter((s) => s !== status)
}

export function isValidBookingTransition(from: string, to: string, isSuperAdmin = false): boolean {
  return availableBookingStatuses(from, isSuperAdmin).includes(to)
}

export type PaymentType = 'full' | 'deposit'

/** Statuses that enter service or finish the booking and share one guided flow. */
export type ServiceTargetStatus = 'in_progress' | 'completed'

/** Warranty is part of the final in_progress → completed step only. */
export function shouldAskWarranty(fromStatus: string, targetStatus: ServiceTargetStatus): boolean {
  return fromStatus === 'in_progress' && targetStatus === 'completed'
}

export type ServicePaymentInput = {
  method: string
  type: PaymentType | 'remaining'
  amount?: number
  invoiceId?: string
}

export type ServicePaymentDecision =
  | { type: 'warranty'; paymentMode: 'none' | 'already_paid' | 'free' }
  | { type: 'new_payment'; requireFull: boolean }
  | { type: 'remaining_payment'; invoiceId: string; total: number; paid: number; remaining: number }

/**
 * Payment comes after the appointment and vehicle steps. The final
 * in_progress → completed transition then asks for warranty. A live unpaid
 * invoice always asks for its remaining balance; an already-paid invoice never
 * asks for the money a second time.
 */
export function decideServicePaymentStep(input: {
  targetStatus: ServiceTargetStatus
  linkedInvoice: InvoiceLike | null | undefined
  bookingTotal: number
}): ServicePaymentDecision {
  const live = input.linkedInvoice && isLiveInvoiceStatus(input.linkedInvoice.status)
    ? input.linkedInvoice
    : null

  if (live) {
    const total = Number(live.total) || 0
    const paid = Number(live.paid_amount) || 0
    const remaining = Math.max(0, total - paid)
    if (remaining <= 0) return { type: 'warranty', paymentMode: 'already_paid' }
    const invoiceId = (live as InvoiceLike & { id?: string }).id || ''
    return { type: 'remaining_payment', invoiceId, total, paid, remaining }
  }

  if ((Number(input.bookingTotal) || 0) <= 0) {
    return { type: 'warranty', paymentMode: 'free' }
  }

  return { type: 'new_payment', requireFull: input.targetStatus === 'completed' }
}

export function bookingHasRegisteredVehicle(input: {
  vehicleId: string | null | undefined
  vin: string | null | undefined
  make: string | null | undefined
  model: string | null | undefined
}): boolean {
  return !!input.vehicleId
    && !!String(input.vin || '').trim()
    && !!String(input.make || '').trim()
    && !!String(input.model || '').trim()
}

export function bookingNeedsReferralConfirmation(input: {
  referralId: string | null | undefined
  source: string | null | undefined
  referral: unknown
}): boolean {
  return !!input.referralId || input.source === 'referral' || !!input.referral
}

export function defaultWarrantySelection(input: {
  warrantyStart: string | null | undefined
  warrantyEnd: string | null | undefined
  years: number
}): { noWarranty: boolean; years: number } {
  const hasSavedWarranty = !!input.warrantyStart && !!input.warrantyEnd
  return {
    noWarranty: !hasSavedWarranty,
    years: hasSavedWarranty ? Math.min(10, Math.max(1, input.years || 1)) : 1,
  }
}

export type PaymentComputation =
  | { ok: true; amount: number; status: 'paid' | 'partially_paid' }
  | { ok: false; error: string }

/**
 * Compute the payment amount for an invoice reset/replacement.
 * A full payment always records the invoice total, never "total - paid".
 */
export function computeInvoicePayment(
  total: number,
  type: PaymentType,
  depositAmount?: number,
): PaymentComputation {
  const invoiceTotal = Number(total)
  const amount = type === 'full' ? invoiceTotal : Number(depositAmount || 0)

  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'المبلغ يجب أن يكون أكبر من صفر' }
  }

  if (amount > invoiceTotal) {
    return {
      ok: false,
      error: `المبلغ (${amount}) أكبر من إجمالي الفاتورة (${invoiceTotal})`,
    }
  }

  return {
    ok: true,
    amount,
    status: amount >= invoiceTotal ? 'paid' : 'partially_paid',
  }
}
