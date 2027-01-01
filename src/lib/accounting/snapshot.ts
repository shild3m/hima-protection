import type {
  AccountingNamedAmount,
  AccountingReceivableBucket,
  AccountingReceivableInvoice,
  AccountingSnapshotLine,
  AccountingSnapshotValues,
  AccountingSummary,
  AccountingWarning,
} from './types'
import type { AccountingPeriodDefinition } from './period'

const RECOGNIZABLE_INVOICE_STATUSES = new Set(['issued', 'partially_paid', 'paid'])

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

function number(value: unknown): number {
  const result = Number(value)
  return Number.isFinite(result) ? result : 0
}

/** Freeze a computed summary into the snapshot's numeric columns. */
export function summaryToSnapshotValues(summary: AccountingSummary): AccountingSnapshotValues {
  return {
    grossSales: summary.sales.grossTotal,
    discountTotal: summary.sales.discountTotal,
    netSalesBeforeRefunds: summary.sales.netSalesBeforeRefunds,
    refundTotal: summary.sales.refundTotal,
    refundNetSales: summary.sales.refundNetSales,
    refundTaxTotal: summary.sales.refundTaxTotal,
    taxTotal: summary.sales.taxTotal,
    netSales: summary.sales.netSales,
    collectedTotal: summary.collections.total,
    refundPayableTotal: summary.collections.refundPayableTotal,
    outstandingTotal: summary.receivables.total,
    expenseGrossTotal: summary.expenses.grossTotal,
    inventoryCostReversalTotal: summary.expenses.inventoryCostReversalTotal,
    expenseNetTotal: summary.expenses.netTotal,
    commissionApprovedTotal: summary.commissions.approvedTotal,
    commissionPaidTotal: summary.commissions.paidTotal,
    netProfit: summary.profit.netProfit,
    netCashFlow: summary.profit.netCashFlow,
    marginPercent: summary.profit.marginPercent,
    invoiceCount: summary.sales.invoiceCount,
    paymentCount: summary.collections.paymentCount,
    expenseCount: summary.expenses.count,
    commissionCount: summary.commissions.approvedCount,
  }
}

/** Column names used by `accounting_period_snapshots`. */
export function snapshotValuesToRow(values: AccountingSnapshotValues): Record<string, number> {
  return {
    gross_sales: values.grossSales,
    discount_total: values.discountTotal,
    net_sales_before_refunds: values.netSalesBeforeRefunds,
    refund_total: values.refundTotal,
    refund_net_sales: values.refundNetSales,
    refund_tax_total: values.refundTaxTotal,
    tax_total: values.taxTotal,
    net_sales: values.netSales,
    collected_total: values.collectedTotal,
    refund_payable_total: values.refundPayableTotal,
    outstanding_total: values.outstandingTotal,
    expense_gross_total: values.expenseGrossTotal,
    inventory_cost_reversal_total: values.inventoryCostReversalTotal,
    expense_net_total: values.expenseNetTotal,
    commission_approved_total: values.commissionApprovedTotal,
    commission_paid_total: values.commissionPaidTotal,
    net_profit: values.netProfit,
    net_cash_flow: values.netCashFlow,
    margin_percent: values.marginPercent,
    invoice_count: values.invoiceCount,
    payment_count: values.paymentCount,
    expense_count: values.expenseCount,
    commission_count: values.commissionCount,
  }
}

function groupLines(
  lines: AccountingSnapshotLine[],
  lineType: AccountingSnapshotLine['lineType'],
  getKey: (line: AccountingSnapshotLine) => string,
  getLabel: (key: string) => string,
): AccountingNamedAmount[] {
  const map = new Map<string, { total: number; count: number }>()
  for (const line of lines) {
    if (line.lineType !== lineType) continue
    const key = getKey(line)
    const current = map.get(key) || { total: 0, count: 0 }
    current.total += number(line.amount)
    current.count += 1
    map.set(key, current)
  }
  return Array.from(map.entries())
    .map(([key, value]) => ({
      key,
      label: getLabel(key),
      total: roundMoney(value.total),
      count: value.count,
    }))
    .sort((a, b) => b.total - a.total)
}

function receivableFromLine(line: AccountingSnapshotLine): AccountingReceivableInvoice {
  const metadata = (line.metadata || {}) as Record<string, unknown>
  return {
    id: line.sourceId || line.id,
    invoiceNumber: line.documentNumber || '—',
    customerName: line.partyName || 'عميل غير محدد',
    issuedDate: line.transactionDate || '',
    total: number(metadata.total),
    paid: number(metadata.paid),
    outstanding: roundMoney(number(line.amount)),
    ageDays: number(metadata.ageDays),
  }
}

const AGING_BUCKETS = [
  { key: '0_30', label: 'من 0 إلى 30 يوماً', min: 0, max: 30 },
  { key: '31_60', label: 'من 31 إلى 60 يوماً', min: 31, max: 60 },
  { key: '61_90', label: 'من 61 إلى 90 يوماً', min: 61, max: 90 },
  { key: 'over_90', label: 'أكثر من 90 يوماً', min: 91, max: Number.MAX_SAFE_INTEGER },
]

function buildAging(invoices: AccountingReceivableInvoice[]): AccountingReceivableBucket[] {
  return AGING_BUCKETS.map((bucket) => {
    const rows = invoices.filter((invoice) => invoice.ageDays >= bucket.min && invoice.ageDays <= bucket.max)
    return {
      key: bucket.key,
      label: bucket.label,
      total: roundMoney(rows.reduce((sum, invoice) => sum + invoice.outstanding, 0)),
      count: rows.length,
    }
  })
}

/**
 * Rebuild the summary a closed period reports. Totals come from the frozen
 * numeric columns, detail comes from the frozen lines, so the report never
 * depends on live tables again.
 */
export function snapshotToSummary(
  values: AccountingSnapshotValues,
  lines: AccountingSnapshotLine[],
  period: AccountingPeriodDefinition,
  warnings: AccountingWarning[],
  sourceCounts: Record<string, unknown>,
): AccountingSummary {
  const receivableInvoices = lines
    .filter((line) => line.lineType === 'receivable')
    .map(receivableFromLine)
    .sort((a, b) => b.ageDays - a.ageDays || b.outstanding - a.outstanding)

  const refundLineCount = lines.filter((line) => line.lineType === 'refund').length
  const paidCommissionLines = lines.filter(
    (line) => line.lineType === 'commission' && (line.metadata as Record<string, unknown>)?.status === 'paid',
  )
  const pendingCommissionTotal = number(sourceCounts.pendingCommissionTotal)
  const pendingCommissionCount = number(sourceCounts.pendingCommissionCount)

  return {
    period,
    sales: {
      grossTotal: roundMoney(number(values.grossSales)),
      discountTotal: roundMoney(number(values.discountTotal)),
      taxTotal: roundMoney(number(values.taxTotal)),
      netSalesBeforeRefunds: roundMoney(number(values.netSalesBeforeRefunds)),
      refundTotal: roundMoney(number(values.refundTotal)),
      refundNetSales: roundMoney(number(values.refundNetSales)),
      refundTaxTotal: roundMoney(number(values.refundTaxTotal)),
      netSales: roundMoney(number(values.netSales)),
      invoiceCount: number(values.invoiceCount),
      refundedInvoiceCount: refundLineCount,
    },
    collections: {
      total: roundMoney(number(values.collectedTotal)),
      paymentCount: number(values.paymentCount),
      refundPayableTotal: roundMoney(number(values.refundPayableTotal)),
      byMethod: groupLines(lines, 'payment', (line) => String((line.metadata as Record<string, unknown>)?.paymentMethod || line.category || 'other'), (key) => lineCategoryLabel(lines, 'payment', key)),
    },
    receivables: {
      total: roundMoney(number(values.outstandingTotal)),
      invoiceCount: receivableInvoices.length,
      invoices: receivableInvoices,
      aging: buildAging(receivableInvoices),
      overpaidCount: number(sourceCounts.overpaidCount),
      paymentHistoryMismatchCount: number(sourceCounts.paymentHistoryMismatchCount),
    },
    expenses: {
      grossTotal: roundMoney(number(values.expenseGrossTotal)),
      inventoryCostReversalTotal: roundMoney(number(values.inventoryCostReversalTotal)),
      netTotal: roundMoney(number(values.expenseNetTotal)),
      count: number(values.expenseCount),
      byCategory: groupLines(lines, 'expense', (line) => String(line.category || 'general'), (key) => key),
    },
    commissions: {
      approvedTotal: roundMoney(number(values.commissionApprovedTotal)),
      approvedCount: number(values.commissionCount),
      paidTotal: roundMoney(number(values.commissionPaidTotal)),
      paidCount: paidCommissionLines.length,
      pendingTotal: roundMoney(pendingCommissionTotal),
      pendingCount: pendingCommissionCount,
    },
    profit: {
      netProfit: roundMoney(number(values.netProfit)),
      marginPercent: roundMoney(number(values.marginPercent)),
      netCashFlow: roundMoney(number(values.netCashFlow)),
    },
    warnings,
  }
}

function lineCategoryLabel(
  lines: AccountingSnapshotLine[],
  lineType: AccountingSnapshotLine['lineType'],
  key: string,
): string {
  const match = lines.find(
    (line) =>
      line.lineType === lineType &&
      String((line.metadata as Record<string, unknown>)?.paymentMethod || line.category || 'other') === key,
  )
  return match?.category || key
}

/** Whether an invoice line counts toward recognized sales. */
export function isRecognizableInvoiceLine(line: AccountingSnapshotLine): boolean {
  return line.lineType === 'invoice' && RECOGNIZABLE_INVOICE_STATUSES.has(String((line.metadata as Record<string, unknown>)?.status || ''))
}
