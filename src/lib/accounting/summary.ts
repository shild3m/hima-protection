import { getRiyadhDateString, parseDateString } from './period'
import { expenseCategoryLabel, paymentMethodLabel } from './labels'
import type {
  AccountingInventoryMovementSource,
  AccountingInvoiceSource,
  AccountingNamedAmount,
  AccountingPaymentSource,
  AccountingReceivableBucket,
  AccountingReceivableInvoice,
  AccountingSummary,
  AccountingSummaryInput,
  AccountingWarning,
} from './types'

const RECOGNIZED_INVOICE_STATUSES = new Set(['issued', 'partially_paid', 'paid'])

function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

function number(value: unknown): number {
  const result = Number(value)
  return Number.isFinite(result) ? result : 0
}

export function roundAccountingMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function isRecognizedInvoice(invoice: AccountingInvoiceSource): boolean {
  return RECOGNIZED_INVOICE_STATUSES.has(invoice.status)
}

function invoiceRecognitionDate(invoice: AccountingInvoiceSource): string {
  return invoice.issued_at || invoice.created_at
}

function invoiceRefundDate(invoice: AccountingInvoiceSource): string {
  return invoice.refund_date || invoice.updated_at
}

function isDateWithinAccountingPeriod(value: string, startDate: string, endDate: string): boolean {
  const date = getRiyadhDateString(new Date(value))
  return date >= startDate && date <= endDate
}

function isDateOnOrBeforeEnd(value: string, endDate: string): boolean {
  return getRiyadhDateString(new Date(value)) <= endDate
}

function daysBetweenDates(laterDate: string, earlierDate: string): number {
  const later = parseDateString(laterDate)
  const earlier = parseDateString(earlierDate)
  if (!later || !earlier) return 0
  const laterUtc = Date.UTC(later.year, later.month - 1, later.day)
  const earlierUtc = Date.UTC(earlier.year, earlier.month - 1, earlier.day)
  return Math.max(0, Math.floor((laterUtc - earlierUtc) / 86400000))
}

function customerName(invoice: AccountingInvoiceSource): string {
  return first(invoice.customer)?.full_name || 'عميل غير محدد'
}

function namedAmounts<T>(
  rows: T[],
  getKey: (row: T) => string,
  getLabel: (key: string) => string,
  getAmount: (row: T) => number,
): AccountingNamedAmount[] {
  const map = new Map<string, { total: number; count: number }>()
  for (const row of rows) {
    const key = getKey(row)
    const current = map.get(key) || { total: 0, count: 0 }
    current.total += getAmount(row)
    current.count += 1
    map.set(key, current)
  }
  return Array.from(map.entries())
    .map(([key, value]) => ({
      key,
      label: getLabel(key),
      total: roundAccountingMoney(value.total),
      count: value.count,
    }))
    .sort((a, b) => b.total - a.total)
}

function buildReceivables(
  invoices: AccountingInvoiceSource[],
  payments: AccountingPaymentSource[],
  endDate: string,
): {
  total: number
  invoices: AccountingReceivableInvoice[]
  aging: AccountingReceivableBucket[]
  overpaidCount: number
  paymentHistoryMismatchCount: number
} {
  const paidByInvoice = new Map<string, number>()
  for (const payment of payments) {
    if (!isDateOnOrBeforeEnd(payment.paid_at, endDate)) continue
    paidByInvoice.set(payment.invoice_id, (paidByInvoice.get(payment.invoice_id) || 0) + number(payment.amount))
  }

  const receivableInvoices: AccountingReceivableInvoice[] = []
  let total = 0
  let overpaidCount = 0
  let paymentHistoryMismatchCount = 0

  for (const invoice of invoices) {
    if (!isRecognizedInvoice(invoice)) continue
    if (!isDateOnOrBeforeEnd(invoiceRecognitionDate(invoice), endDate)) continue

    const paid = paidByInvoice.get(invoice.id) || 0
    const invoiceTotal = number(invoice.total)
    if (paid - invoiceTotal > 0.01) overpaidCount += 1
    if (Math.abs(paid - number(invoice.paid_amount)) > 0.01) paymentHistoryMismatchCount += 1

    const outstanding = Math.max(invoiceTotal - paid, 0)
    if (outstanding <= 0.009) continue

    const issuedDate = getRiyadhDateString(new Date(invoiceRecognitionDate(invoice)))
    const ageDays = daysBetweenDates(endDate, issuedDate)
    total += outstanding
    receivableInvoices.push({
      id: invoice.id,
      invoiceNumber: invoice.invoice_number,
      customerName: customerName(invoice),
      issuedDate,
      total: roundAccountingMoney(invoiceTotal),
      paid: roundAccountingMoney(paid),
      outstanding: roundAccountingMoney(outstanding),
      ageDays,
    })
  }

  receivableInvoices.sort((a, b) => b.ageDays - a.ageDays || b.outstanding - a.outstanding)

  const bucketDefinitions = [
    { key: '0_30', label: 'من 0 إلى 30 يوماً', min: 0, max: 30 },
    { key: '31_60', label: 'من 31 إلى 60 يوماً', min: 31, max: 60 },
    { key: '61_90', label: 'من 61 إلى 90 يوماً', min: 61, max: 90 },
    { key: 'over_90', label: 'أكثر من 90 يوماً', min: 91, max: Number.MAX_SAFE_INTEGER },
  ]

  const aging = bucketDefinitions.map((bucket) => {
    const rows = receivableInvoices.filter((invoice) => invoice.ageDays >= bucket.min && invoice.ageDays <= bucket.max)
    return {
      key: bucket.key,
      label: bucket.label,
      total: roundAccountingMoney(rows.reduce((sum, invoice) => sum + invoice.outstanding, 0)),
      count: rows.length,
    }
  })

  return {
    total: roundAccountingMoney(total),
    invoices: receivableInvoices,
    aging,
    overpaidCount,
    paymentHistoryMismatchCount,
  }
}

function buildInventoryCostReversal(
  refundInvoices: AccountingInvoiceSource[],
  inventoryMovements: AccountingInventoryMovementSource[],
  startDate: string,
  endDate: string,
): number {
  const refundIds = new Set(refundInvoices.map((invoice) => invoice.id))
  if (refundIds.size === 0) return 0

  const originalUsageCosts = new Map<string, number>()
  for (const movement of inventoryMovements) {
    if (movement.type !== 'usage' || movement.quantity >= 0) continue
    if (movement.reference_type !== 'invoice' || !movement.reference_id) continue
    const key = `${movement.reference_id}|${movement.material_id}`
    originalUsageCosts.set(key, (originalUsageCosts.get(key) || 0) + Math.abs(number(movement.total_cost)))
  }

  const reversedKeys = new Set<string>()
  let reversalTotal = 0
  for (const movement of inventoryMovements) {
    if (movement.type !== 'return' || movement.quantity <= 0) continue
    if (movement.reference_type !== 'invoice' || !movement.reference_id) continue
    if (!refundIds.has(movement.reference_id)) continue
    if (!isDateWithinAccountingPeriod(movement.created_at, startDate, endDate)) continue
    const key = `${movement.reference_id}|${movement.material_id}`
    if (reversedKeys.has(key)) continue
    reversedKeys.add(key)
    reversalTotal += originalUsageCosts.get(key) || 0
  }
  return roundAccountingMoney(reversalTotal)
}

export function buildAccountingSummary(input: AccountingSummaryInput): AccountingSummary {
  const { period, invoices, payments, expenses, commissions, inventoryMovements } = input
  const startDate = period.startDate
  const endDate = period.endDate

  const createdInPeriod = invoices.filter((invoice) => isDateWithinAccountingPeriod(invoice.created_at, startDate, endDate))
  const recognizedInPeriod = createdInPeriod.filter(isRecognizedInvoice)
  const draftInPeriod = createdInPeriod.filter((invoice) => invoice.status === 'draft')
  const cancelledInPeriod = createdInPeriod.filter((invoice) => invoice.status === 'cancelled')
  const refundedInPeriod = invoices.filter((invoice) =>
    invoice.status === 'refunded' && isDateWithinAccountingPeriod(invoiceRefundDate(invoice), startDate, endDate),
  )

  const grossTotal = recognizedInPeriod.reduce((sum, invoice) => sum + number(invoice.subtotal), 0)
  const discountTotal = recognizedInPeriod.reduce((sum, invoice) => sum + number(invoice.discount), 0)
  const taxTotal = recognizedInPeriod.reduce((sum, invoice) => sum + number(invoice.tax_amount), 0)
  const netSalesBeforeRefunds = recognizedInPeriod.reduce(
    (sum, invoice) => sum + Math.max(number(invoice.total) - number(invoice.tax_amount), 0),
    0,
  )
  const refundTotal = refundedInPeriod.reduce((sum, invoice) => sum + number(invoice.total), 0)
  const refundTaxTotal = refundedInPeriod.reduce((sum, invoice) => sum + number(invoice.tax_amount), 0)
  const refundNetSales = refundedInPeriod.reduce(
    (sum, invoice) => sum + Math.max(number(invoice.total) - number(invoice.tax_amount), 0),
    0,
  )
  const refundPayableTotal = refundedInPeriod.reduce(
    (sum, invoice) => sum + Math.min(number(invoice.paid_amount), number(invoice.total)),
    0,
  )
  const netSales = netSalesBeforeRefunds - refundNetSales

  const paymentsInPeriod = payments.filter((payment) => isDateWithinAccountingPeriod(payment.paid_at, startDate, endDate))
  const collectedTotal = paymentsInPeriod.reduce((sum, payment) => sum + number(payment.amount), 0)
  const collectionsByMethod = namedAmounts(
    paymentsInPeriod,
    (payment) => payment.payment_method,
    paymentMethodLabel,
    (payment) => number(payment.amount),
  )

  const receivables = buildReceivables(invoices, payments, endDate)

  const expensesInPeriod = expenses.filter((expense) => expense.expense_date >= startDate && expense.expense_date <= endDate)
  const expenseGrossTotal = expensesInPeriod.reduce((sum, expense) => sum + number(expense.amount), 0)
  const inventoryCostReversalTotal = buildInventoryCostReversal(
    refundedInPeriod,
    inventoryMovements,
    startDate,
    endDate,
  )
  const netExpenseTotal = expenseGrossTotal - inventoryCostReversalTotal
  const expensesByCategory = namedAmounts(
    expensesInPeriod,
    (expense) => expense.category || 'general',
    expenseCategoryLabel,
    (expense) => number(expense.amount),
  )

  const approvedCommissions = commissions.filter((commission) =>
    (commission.status === 'approved' || commission.status === 'paid') &&
    !!commission.approved_at &&
    isDateWithinAccountingPeriod(commission.approved_at, startDate, endDate),
  )
  const paidCommissions = commissions.filter((commission) =>
    commission.status === 'paid' &&
    !!commission.paid_at &&
    isDateWithinAccountingPeriod(commission.paid_at, startDate, endDate),
  )
  const pendingCommissions = commissions.filter((commission) =>
    commission.status === 'pending' && isDateOnOrBeforeEnd(commission.created_at, endDate),
  )
  const approvedCommissionTotal = approvedCommissions.reduce((sum, commission) => sum + number(commission.calculated_amount), 0)
  const paidCommissionTotal = paidCommissions.reduce((sum, commission) => sum + number(commission.calculated_amount), 0)
  const pendingCommissionTotal = pendingCommissions.reduce((sum, commission) => sum + number(commission.calculated_amount), 0)

  const netProfit = netSales - netExpenseTotal - approvedCommissionTotal
  const marginPercent = netSales > 0 ? (netProfit / netSales) * 100 : 0
  const netCashFlow = collectedTotal - expenseGrossTotal - paidCommissionTotal

  const warnings: AccountingWarning[] = []
  if (draftInPeriod.length > 0) {
    warnings.push({
      code: 'DRAFT_INVOICES_EXCLUDED',
      severity: 'info',
      message: 'توجد فواتير مسودة غير داخلة في المبيعات',
      count: draftInPeriod.length,
    })
  }
  if (cancelledInPeriod.length > 0) {
    warnings.push({
      code: 'CANCELLED_INVOICES_EXCLUDED',
      severity: 'info',
      message: 'توجد فواتير ملغاة غير داخلة في المبيعات',
      count: cancelledInPeriod.length,
    })
  }
  if (receivables.invoices.length > 0) {
    warnings.push({
      code: 'OUTSTANDING_INVOICES',
      severity: 'warning',
      message: 'توجد مبالغ متبقية على العملاء حتى نهاية الفترة',
      count: receivables.invoices.length,
    })
  }
  if (receivables.overpaidCount > 0) {
    warnings.push({
      code: 'OVERPAID_INVOICES',
      severity: 'error',
      message: 'توجد فواتير مدفوعة بأكثر من قيمتها وتحتاج تصحيحاً',
      count: receivables.overpaidCount,
    })
  }
  if (receivables.paymentHistoryMismatchCount > 0) {
    warnings.push({
      code: 'PAYMENT_HISTORY_MISMATCH',
      severity: 'error',
      message: 'توجد فواتير لا يطابق مجموع دفعاتها إجمالي المدفوع المسجل',
      count: receivables.paymentHistoryMismatchCount,
    })
  }
  const unassignedExpenses = expensesInPeriod.filter((expense) => !expense.branch_id)
  if (unassignedExpenses.length > 0) {
    warnings.push({
      code: 'UNASSIGNED_EXPENSES',
      severity: 'warning',
      message: 'توجد مصروفات بدون فرع محدد',
      count: unassignedExpenses.length,
    })
  }
  const uncategorizedExpenses = expensesInPeriod.filter((expense) => !expense.category)
  if (uncategorizedExpenses.length > 0) {
    warnings.push({
      code: 'UNCATEGORIZED_EXPENSES',
      severity: 'warning',
      message: 'توجد مصروفات بدون تصنيف محدد',
      count: uncategorizedExpenses.length,
    })
  }
  if (refundedInPeriod.length > 0) {
    warnings.push({
      code: 'REFUND_REVIEW_REQUIRED',
      severity: 'warning',
      message: 'توجد فواتير مستردة تحتاج مراجعة التدفق النقدي والعمولات',
      count: refundedInPeriod.length,
    })
  }
  if (pendingCommissions.length > 0) {
    warnings.push({
      code: 'PENDING_COMMISSIONS',
      severity: 'info',
      message: 'توجد عمولات معلقة غير داخلة في صافي الربح',
      count: pendingCommissions.length,
    })
  }
  if (netProfit < 0) {
    warnings.push({
      code: 'NEGATIVE_NET_PROFIT',
      severity: 'warning',
      message: 'صافي نتيجة الفترة سالب ويحتاج مراجعة',
      count: 1,
    })
  }

  return {
    period,
    sales: {
      grossTotal: roundAccountingMoney(grossTotal),
      discountTotal: roundAccountingMoney(discountTotal),
      taxTotal: roundAccountingMoney(taxTotal),
      netSalesBeforeRefunds: roundAccountingMoney(netSalesBeforeRefunds),
      refundTotal: roundAccountingMoney(refundTotal),
      refundNetSales: roundAccountingMoney(refundNetSales),
      refundTaxTotal: roundAccountingMoney(refundTaxTotal),
      netSales: roundAccountingMoney(netSales),
      invoiceCount: recognizedInPeriod.length,
      refundedInvoiceCount: refundedInPeriod.length,
    },
    collections: {
      total: roundAccountingMoney(collectedTotal),
      paymentCount: paymentsInPeriod.length,
      refundPayableTotal: roundAccountingMoney(refundPayableTotal),
      byMethod: collectionsByMethod,
    },
    receivables: {
      total: receivables.total,
      invoiceCount: receivables.invoices.length,
      invoices: receivables.invoices,
      aging: receivables.aging,
      overpaidCount: receivables.overpaidCount,
      paymentHistoryMismatchCount: receivables.paymentHistoryMismatchCount,
    },
    expenses: {
      grossTotal: roundAccountingMoney(expenseGrossTotal),
      inventoryCostReversalTotal,
      netTotal: roundAccountingMoney(netExpenseTotal),
      count: expensesInPeriod.length,
      byCategory: expensesByCategory,
    },
    commissions: {
      approvedTotal: roundAccountingMoney(approvedCommissionTotal),
      approvedCount: approvedCommissions.length,
      paidTotal: roundAccountingMoney(paidCommissionTotal),
      paidCount: paidCommissions.length,
      pendingTotal: roundAccountingMoney(pendingCommissionTotal),
      pendingCount: pendingCommissions.length,
    },
    profit: {
      netProfit: roundAccountingMoney(netProfit),
      marginPercent: roundAccountingMoney(marginPercent),
      netCashFlow: roundAccountingMoney(netCashFlow),
    },
    warnings,
  }
}
