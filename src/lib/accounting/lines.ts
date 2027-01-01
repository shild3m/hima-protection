import { getRiyadhDateString } from './period'
import { commissionStatusLabel, expenseCategoryLabel, invoiceStatusLabel, paymentMethodLabel } from './labels'
import type {
  AccountingSnapshotLineDraft,
  AccountingSummaryInput,
} from './types'

function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

function number(value: unknown): number {
  const result = Number(value)
  return Number.isFinite(result) ? result : 0
}

function localDate(value: string): string {
  return getRiyadhDateString(new Date(value))
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function daysBetween(laterDate: string, earlierDate: string): number {
  const later = new Date(`${laterDate}T00:00:00Z`).getTime()
  const earlier = new Date(`${earlierDate}T00:00:00Z`).getTime()
  if (!Number.isFinite(later) || !Number.isFinite(earlier)) return 0
  return Math.max(0, Math.floor((later - earlier) / 86400000))
}

function customerName(source: { customer?: { full_name: string | null } | { full_name: string | null }[] | null } | null | undefined): string {
  return first(source?.customer)?.full_name || 'عميل غير محدد'
}

/**
 * Detailed lines frozen with a closing snapshot. The report reads these rows
 * instead of recomputing from live tables, so a closed period never changes.
 */
export function buildSnapshotLines(
  input: Pick<AccountingSummaryInput, 'period' | 'invoices' | 'payments' | 'expenses' | 'commissions'>,
  branchId: string | null,
): AccountingSnapshotLineDraft[] {
  const { period, invoices, payments, expenses, commissions } = input
  const lines: AccountingSnapshotLineDraft[] = []

  for (const invoice of invoices) {
    const issuedDate = localDate(invoice.issued_at || invoice.created_at)
    const inPeriod = issuedDate >= period.startDate && issuedDate <= period.endDate
    if (!inPeriod) continue

    if (invoice.status === 'refunded') {
      lines.push({
        lineType: 'refund',
        sourceId: invoice.id,
        branchId: invoice.branch_id ?? branchId,
        documentNumber: invoice.invoice_number,
        transactionDate: localDate(invoice.refund_date || invoice.updated_at),
        partyName: customerName(invoice),
        category: 'استرداد مبيعات',
        description: `استرداد فاتورة ${invoice.invoice_number}`,
        direction: 'out',
        amount: number(invoice.total),
        metadata: {
          status: invoice.status,
          statusLabel: invoiceStatusLabel(invoice.status),
          subtotal: number(invoice.subtotal),
          discount: number(invoice.discount),
          taxAmount: number(invoice.tax_amount),
          paid: number(invoice.paid_amount),
        },
      })
      continue
    }

    if (!['issued', 'partially_paid', 'paid'].includes(invoice.status)) continue

    lines.push({
      lineType: 'invoice',
      sourceId: invoice.id,
      branchId: invoice.branch_id ?? branchId,
      documentNumber: invoice.invoice_number,
      transactionDate: issuedDate,
      partyName: customerName(invoice),
      category: invoiceStatusLabel(invoice.status),
      description: `فاتورة ${invoice.invoice_number}`,
      direction: 'in',
      amount: number(invoice.total),
      metadata: {
        status: invoice.status,
        statusLabel: invoiceStatusLabel(invoice.status),
        subtotal: number(invoice.subtotal),
        discount: number(invoice.discount),
        taxAmount: number(invoice.tax_amount),
        paid: number(invoice.paid_amount),
      },
    })
  }

  const paidByInvoice = new Map<string, number>()
  for (const payment of payments) {
    if (localDate(payment.paid_at) > period.endDate) continue
    paidByInvoice.set(payment.invoice_id, (paidByInvoice.get(payment.invoice_id) || 0) + number(payment.amount))
  }

  for (const invoice of invoices) {
    const issuedDate = localDate(invoice.issued_at || invoice.created_at)
    if (issuedDate > period.endDate) continue
    if (!['issued', 'partially_paid', 'paid'].includes(invoice.status)) continue

    const paid = paidByInvoice.get(invoice.id) || 0
    const outstanding = Math.max(number(invoice.total) - paid, 0)
    if (outstanding <= 0.009) continue

    lines.push({
      lineType: 'receivable',
      sourceId: invoice.id,
      branchId: invoice.branch_id ?? branchId,
      documentNumber: invoice.invoice_number,
      transactionDate: issuedDate,
      partyName: customerName(invoice),
      category: 'مبلغ مستحق',
      description: `مبلغ متبقٍ على فاتورة ${invoice.invoice_number}`,
      direction: 'neutral',
      amount: outstanding,
      metadata: {
        status: invoice.status,
        statusLabel: invoiceStatusLabel(invoice.status),
        total: number(invoice.total),
        paid: roundMoney(paid),
        ageDays: daysBetween(period.endDate, issuedDate),
      },
    })
  }

  for (const payment of payments) {
    const paidDate = localDate(payment.paid_at)
    if (paidDate < period.startDate || paidDate > period.endDate) continue
    const invoice = first(payment.invoice)
    lines.push({
      lineType: 'payment',
      sourceId: payment.id,
      branchId: payment.branch_id ?? branchId,
      documentNumber: invoice?.invoice_number || null,
      transactionDate: paidDate,
      partyName: customerName(invoice),
      category: paymentMethodLabel(payment.payment_method),
      description: `دفعة ${paymentMethodLabel(payment.payment_method)}`,
      direction: 'in',
      amount: number(payment.amount),
      metadata: {
        invoiceId: payment.invoice_id,
        paymentMethod: payment.payment_method,
        paymentMethodLabel: paymentMethodLabel(payment.payment_method),
      },
    })
  }

  for (const expense of expenses) {
    if (expense.expense_date < period.startDate || expense.expense_date > period.endDate) continue
    lines.push({
      lineType: 'expense',
      sourceId: expense.id,
      branchId: expense.branch_id ?? branchId,
      documentNumber: null,
      transactionDate: expense.expense_date,
      partyName: null,
      category: expenseCategoryLabel(expense.category),
      description: expense.title,
      direction: 'out',
      amount: number(expense.amount),
      metadata: {
        category: expense.category,
        categoryLabel: expenseCategoryLabel(expense.category),
        sourceType: expense.source_type,
        notes: expense.notes,
      },
    })
  }

  for (const commission of commissions) {
    const approvedDate = commission.approved_at ? localDate(commission.approved_at) : null
    if (!approvedDate || approvedDate < period.startDate || approvedDate > period.endDate) continue
    if (commission.status !== 'approved' && commission.status !== 'paid') continue
    const dealer = first(commission.dealer)
    lines.push({
      lineType: 'commission',
      sourceId: commission.id,
      branchId: commission.branch_id ?? branchId,
      documentNumber: null,
      transactionDate: approvedDate,
      partyName: dealer?.business_name || 'وكيل غير محدد',
      category: commissionStatusLabel(commission.status),
      description: `عمولة ${commissionStatusLabel(commission.status)}`,
      direction: 'out',
      amount: number(commission.calculated_amount),
      metadata: {
        status: commission.status,
        statusLabel: commissionStatusLabel(commission.status),
        paidAt: commission.paid_at,
      },
    })
  }

  lines.sort((a, b) => {
    const dateCompare = String(a.transactionDate || '').localeCompare(String(b.transactionDate || ''))
    if (dateCompare !== 0) return dateCompare
    return String(a.documentNumber || a.description || '').localeCompare(String(b.documentNumber || b.description || ''))
  })

  return lines
}
