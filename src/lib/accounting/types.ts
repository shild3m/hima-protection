import type { AccountingPeriodDefinition, AccountingPeriodType } from './period'

export type AccountingPeriodStatus = 'open' | 'review' | 'soft_closed' | 'closed' | 'reopened'

export interface AccountingPeriodRecord {
  id: string
  scopeType: 'branch' | 'consolidated'
  branchId: string | null
  branchName: string
  periodType: AccountingPeriodType
  periodKey: string
  startDate: string
  endDate: string
  label: string
  status: AccountingPeriodStatus
  revision: number
  createdAt: string
  updatedAt: string
}

export interface AccountingInvoiceSource {
  id: string
  invoice_number: string
  branch_id: string | null
  status: string
  subtotal: number
  discount: number
  tax_amount: number
  total: number
  paid_amount: number
  created_at: string
  issued_at: string | null
  updated_at: string
  refund_date?: string | null
  customer?: { full_name: string | null } | { full_name: string | null }[] | null
}

export interface AccountingPaymentSource {
  id: string
  invoice_id: string
  branch_id: string | null
  amount: number
  payment_method: string
  paid_at: string
  created_at: string
  invoice?: {
    invoice_number: string
    customer?: { full_name: string | null } | { full_name: string | null }[] | null
  } | {
    invoice_number: string
    customer?: { full_name: string | null } | { full_name: string | null }[] | null
  }[] | null
}

export interface AccountingExpenseSource {
  id: string
  title: string
  branch_id: string | null
  amount: number
  expense_date: string
  category: string | null
  source_type: string | null
  inventory_transaction_id: string | null
  notes: string | null
}

export interface AccountingCommissionSource {
  id: string
  dealer_id: string
  branch_id: string | null
  calculated_amount: number
  status: string
  approved_at: string | null
  paid_at: string | null
  created_at: string
  dealer?: { business_name: string | null } | { business_name: string | null }[] | null
}

export interface AccountingInventoryMovementSource {
  id: string
  material_id: string
  branch_id: string | null
  quantity: number
  type: string
  reference_type: string | null
  reference_id: string | null
  unit_cost: number
  total_cost: number
  created_at: string
  notes: string | null
}

export interface AccountingSummaryInput {
  period: AccountingPeriodDefinition
  invoices: AccountingInvoiceSource[]
  payments: AccountingPaymentSource[]
  expenses: AccountingExpenseSource[]
  commissions: AccountingCommissionSource[]
  inventoryMovements: AccountingInventoryMovementSource[]
}

export interface AccountingNamedAmount {
  key: string
  label: string
  total: number
  count: number
}

export interface AccountingReceivableInvoice {
  id: string
  invoiceNumber: string
  customerName: string
  issuedDate: string
  total: number
  paid: number
  outstanding: number
  ageDays: number
}

export interface AccountingReceivableBucket {
  key: string
  label: string
  total: number
  count: number
}

export interface AccountingWarning {
  code: string
  severity: 'info' | 'warning' | 'error'
  message: string
  count: number
}

export interface AccountingSummary {
  period: AccountingPeriodDefinition
  sales: {
    grossTotal: number
    discountTotal: number
    taxTotal: number
    netSalesBeforeRefunds: number
    refundTotal: number
    refundNetSales: number
    refundTaxTotal: number
    netSales: number
    invoiceCount: number
    refundedInvoiceCount: number
  }
  collections: {
    total: number
    paymentCount: number
    refundPayableTotal: number
    byMethod: AccountingNamedAmount[]
  }
  receivables: {
    total: number
    invoiceCount: number
    invoices: AccountingReceivableInvoice[]
    aging: AccountingReceivableBucket[]
    overpaidCount: number
    paymentHistoryMismatchCount: number
  }
  expenses: {
    grossTotal: number
    inventoryCostReversalTotal: number
    netTotal: number
    count: number
    byCategory: AccountingNamedAmount[]
  }
  commissions: {
    approvedTotal: number
    approvedCount: number
    paidTotal: number
    paidCount: number
    pendingTotal: number
    pendingCount: number
  }
  profit: {
    netProfit: number
    marginPercent: number
    netCashFlow: number
  }
  warnings: AccountingWarning[]
}

export interface AccountingOverviewResult {
  summary: AccountingSummary
  branchId: string | null
  branchName: string
  state: AccountingPeriodState
  sourceCounts: {
    invoices: number
    payments: number
    expenses: number
    commissions: number
    inventoryMovements: number
  }
}

export interface AccountingReadinessCheck {
  code: string
  label: string
  status: 'pass' | 'warning' | 'error' | 'info'
  message: string
  detail?: string
}

export interface AccountingReadinessResult {
  canSoftClose: boolean
  canFinalClose: boolean
  checks: AccountingReadinessCheck[]
}

export interface AccountingLedgerInvoice {
  id: string
  invoiceNumber: string
  customerName: string
  branchName: string
  status: string
  issuedDate: string
  subtotal: number
  discount: number
  taxAmount: number
  total: number
  paid: number
  outstanding: number
}

export interface AccountingLedgerPayment {
  id: string
  invoiceId: string
  invoiceNumber: string
  customerName: string
  branchName: string
  paidAt: string
  paymentMethod: string
  amount: number
}

export interface AccountingLedgerExpense {
  id: string
  title: string
  branchName: string
  expenseDate: string
  category: string
  amount: number
  sourceType: string | null
  notes: string | null
}

export interface AccountingLedgerCommission {
  id: string
  dealerName: string
  branchName: string
  status: string
  amount: number
  approvedAt: string | null
  paidAt: string | null
  createdAt: string
}

export interface AccountingLedgerResult {
  period: AccountingPeriodDefinition
  branchId: string | null
  branchName: string
  invoices: AccountingLedgerInvoice[]
  payments: AccountingLedgerPayment[]
  expenses: AccountingLedgerExpense[]
  commissions: AccountingLedgerCommission[]
}

export interface AccountingSnapshotListItem {
  id: string
  version: number
  snapshotType: 'preview' | 'soft_close' | 'final_close' | 'reopen'
  reportNumber: string | null
  cutoffDate: string
  generatedAt: string
  generatedByName: string
  closingNotes: string | null
}

export interface AccountingSnapshotLine {
  id: string
  lineType: 'invoice' | 'payment' | 'expense' | 'commission' | 'receivable' | 'refund' | 'inventory_cost_reversal'
  sourceId: string | null
  branchId: string | null
  documentNumber: string | null
  transactionDate: string | null
  partyName: string | null
  category: string | null
  description: string | null
  direction: 'in' | 'out' | 'neutral'
  amount: number
  metadata: Record<string, unknown>
}

export type AccountingSnapshotLineDraft = Omit<AccountingSnapshotLine, 'id'>

/** Frozen numeric columns stored on `accounting_period_snapshots`. */
export interface AccountingSnapshotValues {
  grossSales: number
  discountTotal: number
  netSalesBeforeRefunds: number
  refundTotal: number
  refundNetSales: number
  refundTaxTotal: number
  taxTotal: number
  netSales: number
  collectedTotal: number
  refundPayableTotal: number
  outstandingTotal: number
  expenseGrossTotal: number
  inventoryCostReversalTotal: number
  expenseNetTotal: number
  commissionApprovedTotal: number
  commissionPaidTotal: number
  netProfit: number
  netCashFlow: number
  marginPercent: number
  invoiceCount: number
  paymentCount: number
  expenseCount: number
  commissionCount: number
}

export interface AccountingSnapshotRecord {
  id: string
  periodId: string
  version: number
  snapshotType: 'preview' | 'soft_close' | 'final_close' | 'reopen'
  cutoffDate: string
  currency: string
  policyVersion: string
  reportNumber: string | null
  generatedAt: string
  generatedBy: string | null
  generatedByName: string
  closingNotes: string | null
  contentHash: string | null
  summary: AccountingSummary
}

export interface AccountingPeriodState {
  period: AccountingPeriodRecord | null
  snapshot: AccountingSnapshotRecord | null
  readiness: AccountingReadinessResult
}

export interface AccountingSnapshotResult {
  period: AccountingPeriodRecord
  snapshot: AccountingSnapshotRecord
  lines: AccountingSnapshotLine[]
}

export interface AccountingReportRun {
  id: string
  reportNumber: string
  periodId: string | null
  snapshotId: string | null
  reportType: 'monthly_closing' | 'quarterly_closing' | 'yearly_closing' | 'live'
  fileName: string
  generatedBy: string | null
  generatedByName: string
  generatedAt: string
  branchId: string | null
  branchName: string
  status: 'completed' | 'failed'
}

export interface AccountingReportData {
  reportNumber: string
  reportTitle: string
  statusLabel: string
  generatedAt: string
  generatedByName: string
  companyName: string
  companyPhone: string | null
  companyEmail: string | null
  branchName: string
  periodLabel: string
  periodTypeLabel: string
  startDate: string
  endDate: string
  currencyLabel: string
  summary: AccountingSummary
  lines: AccountingSnapshotLine[]
  snapshotId: string | null
  closingNotes: string | null
  closedByName: string | null
  closedAt: string | null
}
