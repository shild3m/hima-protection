'use server'

import { createHash } from 'crypto'
import { z } from 'zod'
import { requireAuth, getSupabaseAdmin } from '@/lib/auth'
import { branchScope } from '@/lib/branch'
import { logAudit } from '@/lib/audit'
import { getContactInfo } from '@/lib/contact-info'
import {
  getRiyadhDateString,
  getPeriodUtcRange,
  parsePeriodKey,
  type AccountingPeriodDefinition,
  type AccountingPeriodType,
} from '@/lib/accounting/period'
import { buildAccountingSummary } from '@/lib/accounting/summary'
import { buildSnapshotLines } from '@/lib/accounting/lines'
import { snapshotToSummary, snapshotValuesToRow, summaryToSnapshotValues } from '@/lib/accounting/snapshot'
import type {
  AccountingCommissionSource,
  AccountingExpenseSource,
  AccountingInventoryMovementSource,
  AccountingInvoiceSource,
  AccountingLedgerCommission,
  AccountingLedgerExpense,
  AccountingLedgerInvoice,
  AccountingLedgerPayment,
  AccountingLedgerResult,
  AccountingOverviewResult,
  AccountingPaymentSource,
  AccountingPeriodRecord,
  AccountingPeriodState,
  AccountingReadinessCheck,
  AccountingReadinessResult,
  AccountingReportData,
  AccountingSnapshotLine,
  AccountingSnapshotLineDraft,
  AccountingSnapshotListItem,
  AccountingSnapshotRecord,
  AccountingSummary,
  AccountingSummaryInput,
} from '@/lib/accounting/types'

type Admin = ReturnType<typeof getSupabaseAdmin>

const AccountingOverviewSchema = z.object({
  branchId: z.string().uuid('الفرع غير صحيح').nullable().optional(),
  periodType: z.enum(['month', 'quarter', 'year']),
  periodKey: z.string().min(1, 'الفترة مطلوبة'),
})

const AccountingPeriodSchema = z.object({
  branchId: z.string().uuid('الفرع غير صحيح').nullable().optional(),
  periodType: z.enum(['month', 'quarter', 'year']),
  periodKey: z.string().min(1, 'الفترة مطلوبة'),
})

const ClosePeriodSchema = AccountingPeriodSchema.extend({
  mode: z.enum(['soft', 'final']),
  notes: z.string().max(1000).optional(),
})

const ReopenPeriodSchema = z.object({
  periodId: z.string().uuid('الفترة غير صحيحة'),
  reason: z.string().min(3, 'سبب إعادة الفتح مطلوب').max(500),
})

const ReportSchema = AccountingPeriodSchema.extend({
  snapshotId: z.string().uuid().nullable().optional(),
})

const PAGE_SIZE = 500

async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = []
  let from = 0
  while (true) {
    const { data, error } = await fetchPage(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(error.message)
    const page = data || []
    rows.push(...page)
    if (page.length < PAGE_SIZE) break
    from += PAGE_SIZE
  }
  return rows
}

type InvoiceRow = AccountingInvoiceSource & {
  customer: { full_name: string | null } | { full_name: string | null }[] | null
}

type PaymentRow = Omit<AccountingPaymentSource, 'invoice'> & {
  invoice: {
    invoice_number: string
    branch_id: string | null
    customer: { full_name: string | null } | { full_name: string | null }[] | null
  } | {
    invoice_number: string
    branch_id: string | null
    customer: { full_name: string | null } | { full_name: string | null }[] | null
  }[] | null
}

type CommissionRow = AccountingCommissionSource & {
  dealer: { business_name: string | null } | { business_name: string | null }[] | null
}

function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

function inPeriod(dateValue: string, period: AccountingPeriodDefinition): boolean {
  const date = getRiyadhDateString(new Date(dateValue))
  return date >= period.startDate && date <= period.endDate
}

interface ScopeResult {
  branchId: string | null
  branchName: string
}

/**
 * Branch-scoped users always see and close their own branch. Everyone else
 * may pick a branch or the consolidated scope.
 */
async function resolveScope(
  user: { role_name: string; branch_id: string | null },
  requestedBranchId: string | null | undefined,
): Promise<ScopeResult | { error: string }> {
  const ownBranchId = branchScope(user)
  const admin = getSupabaseAdmin()

  if (ownBranchId) {
    if (requestedBranchId && requestedBranchId !== ownBranchId) {
      return { error: 'لا يمكنك الوصول لبيانات محاسبة فرع آخر' }
    }
    const { data: branch } = await admin.from('branches').select('name').eq('id', ownBranchId).maybeSingle()
    return { branchId: ownBranchId, branchName: branch?.name || 'فرعي' }
  }

  if (requestedBranchId) {
    const { data: branch } = await admin.from('branches').select('name').eq('id', requestedBranchId).maybeSingle()
    if (!branch) return { error: 'الفرع غير موجود' }
    return { branchId: requestedBranchId, branchName: branch.name }
  }

  return { branchId: null, branchName: 'كل الفروع' }
}

/** Every source row the accounting engine needs for one period. */
async function loadSources(
  admin: Admin,
  period: AccountingPeriodDefinition,
  targetBranchId: string | null,
): Promise<AccountingSummaryInput> {
  const { endUtcExclusive } = getPeriodUtcRange(period)
  const endIso = endUtcExclusive.toISOString()

  let invoiceQuery = admin
    .from('invoices')
    .select('id, invoice_number, branch_id, status, subtotal, discount, tax_amount, total, paid_amount, created_at, issued_at, updated_at, customer:customers(full_name)')
    .lt('created_at', endIso)
  if (targetBranchId) invoiceQuery = invoiceQuery.eq('branch_id', targetBranchId)
  const invoiceRows = await fetchAllRows<InvoiceRow>((from, to) => invoiceQuery.range(from, to))

  let refundAuditQuery = admin
    .from('audit_logs')
    .select('resource_id, created_at, branch_id')
    .eq('action', 'invoice_refunded')
    .lt('created_at', endIso)
  if (targetBranchId) refundAuditQuery = refundAuditQuery.eq('branch_id', targetBranchId)
  const refundAuditRows = await fetchAllRows<{ resource_id: string | null; created_at: string; branch_id: string | null }>((from, to) => refundAuditQuery.range(from, to))
  const refundDateByInvoice = new Map<string, string>()
  for (const row of refundAuditRows) {
    if (row.resource_id && !refundDateByInvoice.has(row.resource_id)) {
      refundDateByInvoice.set(row.resource_id, row.created_at)
    }
  }

  const invoices: AccountingInvoiceSource[] = invoiceRows.map((invoice) => ({
    ...invoice,
    subtotal: Number(invoice.subtotal) || 0,
    discount: Number(invoice.discount) || 0,
    tax_amount: Number(invoice.tax_amount) || 0,
    total: Number(invoice.total) || 0,
    paid_amount: Number(invoice.paid_amount) || 0,
    refund_date: refundDateByInvoice.get(invoice.id) || null,
  }))

  const paymentRows = await fetchAllRows<PaymentRow>((from, to) => admin
    .from('payments')
    .select('id, invoice_id, branch_id, amount, payment_method, paid_at, created_at, invoice:invoices(invoice_number, branch_id, customer:customers(full_name))')
    .lt('paid_at', endIso)
    .range(from, to))
  const payments: AccountingPaymentSource[] = paymentRows
    .filter((payment) => {
      if (!targetBranchId) return true
      const invoice = first(payment.invoice)
      return payment.branch_id === targetBranchId || (!payment.branch_id && invoice?.branch_id === targetBranchId)
    })
    .map((payment) => ({
      ...payment,
      amount: Number(payment.amount) || 0,
      invoice: first(payment.invoice),
    }))

  let expenseQuery = admin
    .from('expenses')
    .select('id, title, branch_id, amount, expense_date, category, source_type, inventory_transaction_id, notes')
    .gte('expense_date', period.startDate)
    .lte('expense_date', period.endDate)
  if (targetBranchId) expenseQuery = expenseQuery.eq('branch_id', targetBranchId)
  const expenseRows = await fetchAllRows<AccountingExpenseSource>((from, to) => expenseQuery.range(from, to))
  const expenses: AccountingExpenseSource[] = expenseRows.map((expense) => ({
    ...expense,
    amount: Number(expense.amount) || 0,
  }))

  const commissionRows = await fetchAllRows<CommissionRow>((from, to) => admin
    .from('commissions')
    .select('id, dealer_id, branch_id, calculated_amount, status, approved_at, paid_at, created_at, dealer:dealers(business_name)')
    .lt('created_at', endIso)
    .range(from, to))
  const commissions: AccountingCommissionSource[] = commissionRows
    .filter((commission) => !targetBranchId || commission.branch_id === targetBranchId)
    .map((commission) => ({
      ...commission,
      calculated_amount: Number(commission.calculated_amount) || 0,
      dealer: first(commission.dealer),
    }))

  const refundedInvoiceIds = invoices
    .filter((invoice) => {
      if (invoice.status !== 'refunded') return false
      const refundDate = invoice.refund_date || invoice.updated_at
      const localDate = getRiyadhDateString(new Date(refundDate))
      return localDate >= period.startDate && localDate <= period.endDate
    })
    .map((invoice) => invoice.id)

  let inventoryMovements: AccountingInventoryMovementSource[] = []
  if (refundedInvoiceIds.length > 0) {
    let movementQuery = admin
      .from('inventory_transactions')
      .select('id, material_id, branch_id, quantity, type, reference_type, reference_id, unit_cost, total_cost, created_at, notes')
      .eq('reference_type', 'invoice')
      .in('reference_id', refundedInvoiceIds)
    if (targetBranchId) movementQuery = movementQuery.eq('branch_id', targetBranchId)
    const movementRows = await fetchAllRows<AccountingInventoryMovementSource>((from, to) => movementQuery.range(from, to))
    inventoryMovements = movementRows.map((movement) => ({
      ...movement,
      quantity: Number(movement.quantity) || 0,
      unit_cost: Number(movement.unit_cost) || 0,
      total_cost: Number(movement.total_cost) || 0,
    }))
  }

  return { period, invoices, payments, expenses, commissions, inventoryMovements }
}

function buildReadiness(
  period: AccountingPeriodDefinition,
  summary: AccountingSummary,
  status: AccountingPeriodRecord['status'] | null,
): AccountingReadinessResult {
  const checks: AccountingReadinessCheck[] = []
  const today = getRiyadhDateString()
  const periodEnded = period.endDate <= today

  checks.push(periodEnded
    ? { code: 'PERIOD_ENDED', label: 'انتهاء الفترة', status: 'pass', message: 'انتهت الفترة و يمكن إقفالها' }
    : { code: 'PERIOD_NOT_ENDED', label: 'انتهاء الفترة', status: 'error', message: 'الفترة لم تنتهِ بعد', detail: `ينتهي ${period.endDate}` })

  const movementCount = summary.sales.invoiceCount + summary.collections.paymentCount + summary.expenses.count + summary.commissions.approvedCount
  checks.push(movementCount > 0
    ? { code: 'MOVEMENTS_EXIST', label: 'الحركات المالية', status: 'pass', message: `${movementCount} حركة مالية داخل الفترة` }
    : { code: 'NO_MOVEMENTS', label: 'الحركات المالية', status: 'warning', message: 'لا توجد حركات مالية داخل الفترة' })

  if (summary.receivables.overpaidCount > 0) {
    checks.push({
      code: 'OVERPAID_INVOICES',
      label: 'فواتير مدفوعة أكثر من قيمتها',
      status: 'error',
      message: `${summary.receivables.overpaidCount} فاتورة تحتاج تصحيحاً قبل الإقفال النهائي`,
    })
  }

  if (summary.receivables.paymentHistoryMismatchCount > 0) {
    checks.push({
      code: 'PAYMENT_HISTORY_MISMATCH',
      label: 'تطابق سجل الدفعات',
      status: 'error',
      message: `${summary.receivables.paymentHistoryMismatchCount} فاتورة لا يطابق مجموع دفعاتها إجمالي المدفوع`,
    })
  }

  if (summary.receivables.invoices.length > 0) {
    checks.push({
      code: 'OUTSTANDING_INVOICES',
      label: 'المبالغ المتبقية',
      status: 'warning',
      message: `${summary.receivables.invoices.length} فاتورة بقي متبقٍ`,
      detail: `${summary.receivables.total.toFixed(2)} ر.س`,
    })
  }

  const unassigned = summary.warnings.find((warning) => warning.code === 'UNASSIGNED_EXPENSES')
  if (unassigned) {
    checks.push({ code: 'UNASSIGNED_EXPENSES', label: 'مصروفات بدون فرع', status: 'warning', message: unassigned.message, detail: `${unassigned.count}` })
  }

  const uncategorized = summary.warnings.find((warning) => warning.code === 'UNCATEGORIZED_EXPENSES')
  if (uncategorized) {
    checks.push({ code: 'UNCATEGORIZED_EXPENSES', label: 'مصروفات بدون تصنيف', status: 'warning', message: uncategorized.message, detail: `${uncategorized.count}` })
  }

  if (summary.commissions.pendingCount > 0) {
    checks.push({
      code: 'PENDING_COMMISSIONS',
      label: 'عمولات معلقة',
      status: 'warning',
      message: `${summary.commissions.pendingCount} عمولة معلقة خارج صافي الربح`,
      detail: `${summary.commissions.pendingTotal.toFixed(2)} ر.س`,
    })
  }

  if (status === 'closed') {
    checks.push({ code: 'ALREADY_CLOSED', label: 'حالة الفترة', status: 'info', message: 'الفترة مغلقة نهائياً' })
  } else if (status === 'soft_closed') {
    checks.push({ code: 'SOFT_CLOSED', label: 'حالة الفترة', status: 'info', message: 'الفترة مغلقة مبدئياً وجاهزة للإقفال النهائي' })
  } else if (status === 'reopened') {
    checks.push({ code: 'REOPENED', label: 'حالة الفترة', status: 'warning', message: 'أُعيد فتح هذه الفترة بعد إقفالها' })
  } else {
    checks.push({ code: 'PERIOD_OPEN', label: 'حالة الفترة', status: 'pass', message: 'الفترة مفتوحة' })
  }

  const hasError = checks.some((check) => check.status === 'error')
  const canSoftClose = periodEnded && status !== 'closed'
  const canFinalClose = periodEnded && status === 'soft_closed' && !hasError

  return { canSoftClose, canFinalClose, checks }
}

interface PeriodRow {
  id: string
  scope_type: 'branch' | 'consolidated'
  branch_id: string | null
  period_type: AccountingPeriodType
  period_key: string
  start_date: string
  end_date: string
  status: AccountingPeriodRecord['status']
  revision: number
  notes: string | null
  created_at: string
  updated_at: string
  current_snapshot_id: string | null
  branch?: { name: string } | { name: string }[] | null
}

function mapPeriodRow(row: PeriodRow): AccountingPeriodRecord {
  const definition = parsePeriodKey(row.period_type, row.period_key)
  const branch = first(row.branch)
  return {
    id: row.id,
    scopeType: row.scope_type,
    branchId: row.branch_id,
    branchName: branch?.name || 'كل الفروع',
    periodType: row.period_type,
    periodKey: row.period_key,
    startDate: row.start_date,
    endDate: row.end_date,
    label: definition?.label || row.period_key,
    status: row.status,
    revision: Number(row.revision) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

const PERIOD_SELECT = 'id, scope_type, branch_id, period_type, period_key, start_date, end_date, status, revision, notes, created_at, updated_at, current_snapshot_id, branch:branches(name)'

async function findPeriodRow(
  admin: Admin,
  scope: ScopeResult,
  periodType: AccountingPeriodType,
  periodKey: string,
): Promise<PeriodRow | null> {
  let query = admin
    .from('accounting_periods')
    .select(PERIOD_SELECT)
    .eq('period_type', periodType)
    .eq('period_key', periodKey)
    .eq('scope_type', scope.branchId ? 'branch' : 'consolidated')
  query = scope.branchId ? query.eq('branch_id', scope.branchId) : query.is('branch_id', null)
  const { data, error } = await query.maybeSingle()
  if (error) throw new Error(error.message)
  return (data as PeriodRow | null) || null
}

interface SnapshotRow {
  id: string
  period_id: string
  version: number
  snapshot_type: AccountingSnapshotRecord['snapshotType']
  cutoff_date: string
  currency: string
  policy_version: string
  gross_sales: number
  discount_total: number
  net_sales_before_refunds: number
  refund_total: number
  refund_net_sales: number
  refund_tax_total: number
  tax_total: number
  net_sales: number
  collected_total: number
  refund_payable_total: number
  outstanding_total: number
  expense_gross_total: number
  inventory_cost_reversal_total: number
  expense_net_total: number
  commission_approved_total: number
  commission_paid_total: number
  net_profit: number
  net_cash_flow: number
  margin_percent: number
  invoice_count: number
  payment_count: number
  expense_count: number
  commission_count: number
  warnings: unknown
  source_counts: unknown
  closing_notes: string | null
  content_hash: string | null
  report_number: string | null
  generated_by: string | null
  generated_at: string
  staff?: { full_name: string | null } | { full_name: string | null }[] | null
}

async function staffNames(admin: Admin, userIds: Array<string | null>): Promise<Map<string, string>> {
  const ids = Array.from(new Set(userIds.filter((id): id is string => !!id)))
  const names = new Map<string, string>()
  if (ids.length === 0) return names
  const { data } = await admin.from('staff').select('user_id, full_name').in('user_id', ids)
  for (const row of data || []) {
    if (row.user_id) names.set(row.user_id, row.full_name || '')
  }
  return names
}

function mapSnapshotRow(
  row: SnapshotRow,
  period: AccountingPeriodDefinition,
  lines: AccountingSnapshotLine[],
  generatedByName: string,
): { snapshot: AccountingSnapshotRecord; summary: AccountingSummary } {
  const warnings = Array.isArray(row.warnings) ? (row.warnings as AccountingSummary['warnings']) : []
  const sourceCounts = (row.source_counts && typeof row.source_counts === 'object' ? row.source_counts : {}) as Record<string, unknown>
  const summary = snapshotToSummary(
    {
      grossSales: Number(row.gross_sales) || 0,
      discountTotal: Number(row.discount_total) || 0,
      netSalesBeforeRefunds: Number(row.net_sales_before_refunds) || 0,
      refundTotal: Number(row.refund_total) || 0,
      refundNetSales: Number(row.refund_net_sales) || 0,
      refundTaxTotal: Number(row.refund_tax_total) || 0,
      taxTotal: Number(row.tax_total) || 0,
      netSales: Number(row.net_sales) || 0,
      collectedTotal: Number(row.collected_total) || 0,
      refundPayableTotal: Number(row.refund_payable_total) || 0,
      outstandingTotal: Number(row.outstanding_total) || 0,
      expenseGrossTotal: Number(row.expense_gross_total) || 0,
      inventoryCostReversalTotal: Number(row.inventory_cost_reversal_total) || 0,
      expenseNetTotal: Number(row.expense_net_total) || 0,
      commissionApprovedTotal: Number(row.commission_approved_total) || 0,
      commissionPaidTotal: Number(row.commission_paid_total) || 0,
      netProfit: Number(row.net_profit) || 0,
      netCashFlow: Number(row.net_cash_flow) || 0,
      marginPercent: Number(row.margin_percent) || 0,
      invoiceCount: Number(row.invoice_count) || 0,
      paymentCount: Number(row.payment_count) || 0,
      expenseCount: Number(row.expense_count) || 0,
      commissionCount: Number(row.commission_count) || 0,
    },
    lines,
    period,
    warnings,
    sourceCounts,
  )

  return {
    snapshot: {
      id: row.id,
      periodId: row.period_id,
      version: Number(row.version) || 1,
      snapshotType: row.snapshot_type,
      cutoffDate: row.cutoff_date,
      currency: row.currency,
      policyVersion: row.policy_version,
      reportNumber: row.report_number,
      generatedAt: row.generated_at,
      generatedBy: row.generated_by,
      generatedByName,
      closingNotes: row.closing_notes,
      contentHash: row.content_hash,
      summary,
    },
    summary,
  }
}

const SNAPSHOT_SELECT = 'id, period_id, version, snapshot_type, cutoff_date, currency, policy_version, gross_sales, discount_total, net_sales_before_refunds, refund_total, refund_net_sales, refund_tax_total, tax_total, net_sales, collected_total, refund_payable_total, outstanding_total, expense_gross_total, inventory_cost_reversal_total, expense_net_total, commission_approved_total, commission_paid_total, net_profit, net_cash_flow, margin_percent, invoice_count, payment_count, expense_count, commission_count, warnings, source_counts, closing_notes, content_hash, report_number, generated_by, generated_at'

async function loadLines(admin: Admin, snapshotId: string): Promise<AccountingSnapshotLine[]> {
  const { data, error } = await admin
    .from('accounting_snapshot_lines')
    .select('id, line_type, source_id, branch_id, document_number, transaction_date, party_name, category, description, direction, amount, metadata')
    .eq('snapshot_id', snapshotId)
    .order('transaction_date', { ascending: true })
  if (error) throw new Error(error.message)
  return (data || []).map((row: Record<string, unknown>) => ({
    id: String(row.id),
    lineType: row.line_type as AccountingSnapshotLine['lineType'],
    sourceId: (row.source_id as string | null) || null,
    branchId: (row.branch_id as string | null) || null,
    documentNumber: (row.document_number as string | null) || null,
    transactionDate: (row.transaction_date as string | null) || null,
    partyName: (row.party_name as string | null) || null,
    category: (row.category as string | null) || null,
    description: (row.description as string | null) || null,
    direction: row.direction as AccountingSnapshotLine['direction'],
    amount: Number(row.amount) || 0,
    metadata: (row.metadata as Record<string, unknown>) || {},
  }))
}

async function loadSnapshotState(
  admin: Admin,
  periodRow: PeriodRow,
  definition: AccountingPeriodDefinition,
): Promise<{ snapshot: AccountingSnapshotRecord; summary: AccountingSummary; lines: AccountingSnapshotLine[] } | null> {
  const { data, error } = await admin
    .from('accounting_period_snapshots')
    .select(SNAPSHOT_SELECT)
    .eq('period_id', periodRow.id)
    .eq('is_current', true)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null

  const rows = [data as SnapshotRow]
  const names = await staffNames(admin, [rows[0].generated_by])
  const lines = await loadLines(admin, rows[0].id)
  const mapped = mapSnapshotRow(rows[0], definition, lines, names.get(rows[0].generated_by || '') || 'غير معروف')
  return { ...mapped, lines }
}

async function buildState(
  admin: Admin,
  scope: ScopeResult,
  definition: AccountingPeriodDefinition,
  sources: AccountingSummaryInput,
  summary: AccountingSummary,
): Promise<AccountingPeriodState> {
  const periodRow = await findPeriodRow(admin, scope, definition.type, definition.key)
  const period = periodRow ? mapPeriodRow(periodRow) : null
  const snapshotState = periodRow ? await loadSnapshotState(admin, periodRow, definition) : null

  return {
    period,
    snapshot: snapshotState?.snapshot || null,
    readiness: buildReadiness(definition, summary, periodRow?.status || null),
  }
}

async function resolveInput(
  user: { role_name: string; branch_id: string | null },
  input: { branchId?: string | null; periodType: AccountingPeriodType; periodKey: string },
): Promise<{ scope: ScopeResult; definition: AccountingPeriodDefinition } | { error: string }> {
  const definition = parsePeriodKey(input.periodType, input.periodKey)
  if (!definition) return { error: 'الفترة المحاسبية غير صحيحة' }
  const scope = await resolveScope(user, input.branchId)
  if ('error' in scope) return scope
  return { scope, definition }
}

export async function getAccountingOverview(input: z.infer<typeof AccountingOverviewSchema>): Promise<
  | { success: true; data: AccountingOverviewResult }
  | { success: false; error: string }
> {
  const user = await requireAuth()
  if (!user.permissions.includes('accounting:read')) {
    return { success: false, error: 'ليس لديك صلاحية لعرض المحاسبة' }
  }

  try {
    const validated = AccountingOverviewSchema.parse(input)
    const resolved = await resolveInput(user, validated)
    if ('error' in resolved) return { success: false, error: resolved.error }
    const { scope, definition } = resolved

    const admin = getSupabaseAdmin()
    const sources = await loadSources(admin, definition, scope.branchId)
    const summary = buildAccountingSummary(sources)

    if (definition.startDate > getRiyadhDateString()) {
      summary.warnings.push({
        code: 'FUTURE_PERIOD',
        severity: 'info',
        message: 'هذه الفترة لم تبدأ بعد',
        count: 1,
      })
    }

    const state = await buildState(admin, scope, definition, sources, summary)

    return {
      success: true,
      data: {
        summary,
        branchId: scope.branchId,
        branchName: scope.branchName,
        sourceCounts: {
          invoices: sources.invoices.length,
          payments: sources.payments.length,
          expenses: sources.expenses.length,
          commissions: sources.commissions.length,
          inventoryMovements: sources.inventoryMovements.length,
        },
        state,
      },
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: error.issues[0]?.message || 'بيانات المحاسبة غير صحيحة' }
    }
    console.error('Accounting overview error:', error)
    return { success: false, error: 'تعذر حساب البيانات المحاسبية، يرجى المحاولة مرة أخرى' }
  }
}

export async function getAccountingLedger(input: z.infer<typeof AccountingPeriodSchema>): Promise<
  | { success: true; data: AccountingLedgerResult }
  | { success: false; error: string }
> {
  const user = await requireAuth()
  if (!user.permissions.includes('accounting:read')) {
    return { success: false, error: 'ليس لديك صلاحية لعرض حركات المحاسبة' }
  }

  try {
    const validated = AccountingPeriodSchema.parse(input)
    const resolved = await resolveInput(user, validated)
    if ('error' in resolved) return { success: false, error: resolved.error }
    const { scope, definition } = resolved

    const admin = getSupabaseAdmin()
    const sources = await loadSources(admin, definition, scope.branchId)

    const invoices: AccountingLedgerInvoice[] = sources.invoices
      .filter((invoice) => {
        const issued = invoice.issued_at || invoice.created_at
        return inPeriod(issued, definition) || (invoice.status === 'refunded' && invoice.refund_date && inPeriod(invoice.refund_date, definition))
      })
      .map((invoice) => ({
        id: invoice.id,
        invoiceNumber: invoice.invoice_number,
        customerName: first(invoice.customer)?.full_name || 'عميل غير محدد',
        branchName: scope.branchName,
        status: invoice.status,
        issuedDate: getRiyadhDateString(new Date(invoice.issued_at || invoice.created_at)),
        subtotal: Number(invoice.subtotal) || 0,
        discount: Number(invoice.discount) || 0,
        taxAmount: Number(invoice.tax_amount) || 0,
        total: Number(invoice.total) || 0,
        paid: Number(invoice.paid_amount) || 0,
        outstanding: Math.max((Number(invoice.total) || 0) - (Number(invoice.paid_amount) || 0), 0),
      }))
      .sort((a, b) => b.issuedDate.localeCompare(a.issuedDate))

    const payments: AccountingLedgerPayment[] = sources.payments
      .filter((payment) => inPeriod(payment.paid_at, definition))
      .map((payment) => {
        const invoice = first(payment.invoice)
        return {
          id: payment.id,
          invoiceId: payment.invoice_id,
          invoiceNumber: invoice?.invoice_number || '—',
          customerName: first(invoice?.customer)?.full_name || 'عميل غير محدد',
          branchName: scope.branchName,
          paidAt: payment.paid_at,
          paymentMethod: payment.payment_method,
          amount: Number(payment.amount) || 0,
        }
      })
      .sort((a, b) => b.paidAt.localeCompare(a.paidAt))

    const expenses: AccountingLedgerExpense[] = sources.expenses
      .filter((expense) => expense.expense_date >= definition.startDate && expense.expense_date <= definition.endDate)
      .map((expense) => ({
        id: expense.id,
        title: expense.title,
        branchName: scope.branchName,
        expenseDate: expense.expense_date,
        category: expense.category || 'general',
        amount: Number(expense.amount) || 0,
        sourceType: expense.source_type,
        notes: expense.notes,
      }))
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))

    const commissions: AccountingLedgerCommission[] = sources.commissions
      .filter((commission) => !!commission.approved_at && inPeriod(commission.approved_at, definition))
      .map((commission) => ({
        id: commission.id,
        dealerName: first(commission.dealer)?.business_name || 'وكيل غير محدد',
        branchName: scope.branchName,
        status: commission.status,
        amount: Number(commission.calculated_amount) || 0,
        approvedAt: commission.approved_at,
        paidAt: commission.paid_at,
        createdAt: commission.created_at,
      }))
      .sort((a, b) => String(b.approvedAt || b.createdAt).localeCompare(String(a.approvedAt || a.createdAt)))

    return {
      success: true,
      data: {
        period: definition,
        branchId: scope.branchId,
        branchName: scope.branchName,
        invoices,
        payments,
        expenses,
        commissions,
      },
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: error.issues[0]?.message || 'بيانات الحركات غير صحيحة' }
    }
    console.error('Accounting ledger error:', error)
    return { success: false, error: 'تعذر عرض الحركات المحاسبية، يرجى المحاولة مرة أخرى' }
  }
}

export async function getAccountingPeriods(input: { branchId?: string | null; limit?: number } = {}): Promise<
  | { success: true; data: AccountingPeriodRecord[] }
  | { success: false; error: string }
> {
  const user = await requireAuth()
  if (!user.permissions.includes('accounting:read')) {
    return { success: false, error: 'ليس لديك صلاحية لعرض الفترات المحاسبية' }
  }

  try {
    const scope = await resolveScope(user, input.branchId)
    if ('error' in scope) return { success: false, error: scope.error }

    const admin = getSupabaseAdmin()
    let query = admin
      .from('accounting_periods')
      .select(PERIOD_SELECT)
      .order('start_date', { ascending: false })
      .limit(Math.min(Math.max(input.limit || 50, 1), 100))

    if (scope.branchId) query = query.eq('branch_id', scope.branchId)

    const { data, error } = await query
    if (error) {
      console.error('Get accounting periods error:', error)
      return { success: false, error: 'تعذر عرض الفترات المحاسبية' }
    }

    return { success: true, data: (data as PeriodRow[]).map(mapPeriodRow) }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

function contentHash(
  definition: AccountingPeriodDefinition,
  scope: ScopeResult,
  summary: AccountingSummary,
  lines: AccountingSnapshotLineDraft[],
): string {
  const canonical = JSON.stringify({
    period: `${definition.type}:${definition.key}`,
    branch: scope.branchId || 'consolidated',
    summary,
    lines: lines.map((line) => [
      line.lineType,
      line.sourceId,
      line.documentNumber,
      line.transactionDate,
      line.direction,
      line.amount,
    ]),
  })
  return createHash('sha256').update(canonical).digest('hex')
}

async function insertLines(admin: Admin, snapshotId: string, lines: AccountingSnapshotLineDraft[]): Promise<void> {
  const chunkSize = 400
  for (let index = 0; index < lines.length; index += chunkSize) {
    const chunk = lines.slice(index, index + chunkSize).map((line) => ({ ...line, snapshot_id: snapshotId }))
    const { error } = await admin.from('accounting_snapshot_lines').insert(chunk)
    if (error) throw new Error(error.message)
  }
}

async function supersedeCurrentSnapshot(admin: Admin, periodId: string): Promise<void> {
  const { error } = await admin
    .from('accounting_period_snapshots')
    .update({ is_current: false, superseded_at: new Date().toISOString() })
    .eq('period_id', periodId)
    .eq('is_current', true)
  if (error) throw new Error(error.message)
}

async function nextSnapshotVersion(admin: Admin, periodId: string): Promise<number> {
  const { data, error } = await admin
    .from('accounting_period_snapshots')
    .select('version')
    .eq('period_id', periodId)
    .order('version', { ascending: false })
    .limit(1)
  if (error) throw new Error(error.message)
  return data && data.length > 0 ? Number(data[0].version) + 1 : 1
}

async function ensurePeriodRow(
  admin: Admin,
  user: { auth_user_id: string },
  scope: ScopeResult,
  definition: AccountingPeriodDefinition,
): Promise<PeriodRow> {
  const existing = await findPeriodRow(admin, scope, definition.type, definition.key)
  if (existing) return existing

  const { data, error } = await admin
    .from('accounting_periods')
    .insert({
      scope_type: scope.branchId ? 'branch' : 'consolidated',
      branch_id: scope.branchId,
      period_type: definition.type,
      period_key: definition.key,
      start_date: definition.startDate,
      end_date: definition.endDate,
      status: 'open',
      created_by: user.auth_user_id,
    })
    .select(PERIOD_SELECT)
    .single()
  if (error) throw new Error(error.message)
  return data as PeriodRow
}

export async function closeAccountingPeriod(input: z.infer<typeof ClosePeriodSchema>): Promise<
  | { success: true; data: AccountingPeriodState }
  | { success: false; error: string }
> {
  const user = await requireAuth()
  if (!user.permissions.includes('accounting:close')) {
    return { success: false, error: 'ليس لديك صلاحية لإقفال الفترة المحاسبية' }
  }

  try {
    const validated = ClosePeriodSchema.parse(input)
    const resolved = await resolveInput(user, validated)
    if ('error' in resolved) return { success: false, error: resolved.error }
    const { scope, definition } = resolved

    const admin = getSupabaseAdmin()
    const sources = await loadSources(admin, definition, scope.branchId)
    const summary = buildAccountingSummary(sources)
    const existingPeriod = await findPeriodRow(admin, scope, definition.type, definition.key)
    const readiness = buildReadiness(definition, summary, existingPeriod?.status || null)

    if (validated.mode === 'soft' && !readiness.canSoftClose) {
      const blocking = readiness.checks.find((check) => check.status === 'error')
      return { success: false, error: blocking?.message || 'لا يمكن إقفال الفترة مبدئياً' }
    }
    if (validated.mode === 'final' && !readiness.canFinalClose) {
      if (existingPeriod?.status !== 'soft_closed') {
        return { success: false, error: 'أقفل الفترة مبدئياً أولاً قبل الإقفال النهائي' }
      }
      const blocking = readiness.checks.find((check) => check.status === 'error')
      return { success: false, error: blocking?.message || 'لا يمكن الإقفال النهائي قبل معالجة الأخطاء' }
    }

    const periodRow = await ensurePeriodRow(admin, user, scope, definition)
    const version = await nextSnapshotVersion(admin, periodRow.id)
    const lines = buildSnapshotLines(sources, scope.branchId)
    const now = new Date().toISOString()
    const snapshotType = validated.mode === 'soft' ? 'soft_close' : 'final_close'
    const reportNumber = `RPT-${definition.type === 'month' ? 'M' : definition.type === 'quarter' ? 'Q' : 'Y'}-${definition.key}-v${version}`

    await supersedeCurrentSnapshot(admin, periodRow.id)

    const { data: snapshotRow, error: snapshotError } = await admin
      .from('accounting_period_snapshots')
      .insert({
        period_id: periodRow.id,
        version,
        snapshot_type: snapshotType,
        cutoff_date: definition.endDate,
        ...snapshotValuesToRow(summaryToSnapshotValues(summary)),
        warnings: summary.warnings,
        source_counts: {
          invoices: sources.invoices.length,
          payments: sources.payments.length,
          expenses: sources.expenses.length,
          commissions: sources.commissions.length,
          inventoryMovements: sources.inventoryMovements.length,
          pendingCommissionTotal: summary.commissions.pendingTotal,
          pendingCommissionCount: summary.commissions.pendingCount,
          overpaidCount: summary.receivables.overpaidCount,
          paymentHistoryMismatchCount: summary.receivables.paymentHistoryMismatchCount,
        },
        closing_notes: validated.notes?.trim() || null,
        content_hash: contentHash(definition, scope, summary, lines),
        report_number: reportNumber,
        generated_by: user.auth_user_id,
        generated_at: now,
      })
      .select('id')
      .single()
    if (snapshotError) throw new Error(snapshotError.message)

    await insertLines(admin, snapshotRow.id, lines)

    const periodUpdate: Record<string, unknown> = {
      status: validated.mode === 'soft' ? 'soft_closed' : 'closed',
      revision: Number(periodRow.revision || 0) + 1,
      current_snapshot_id: snapshotRow.id,
      notes: validated.notes?.trim() || periodRow.notes,
    }
    if (validated.mode === 'soft') {
      periodUpdate.soft_closed_by = user.auth_user_id
      periodUpdate.soft_closed_at = now
    } else {
      periodUpdate.closed_by = user.auth_user_id
      periodUpdate.closed_at = now
    }

    const { error: periodError } = await admin
      .from('accounting_periods')
      .update(periodUpdate)
      .eq('id', periodRow.id)
    if (periodError) throw new Error(periodError.message)

    await logAudit({
      userId: user.auth_user_id,
      action: validated.mode === 'soft' ? 'accounting_period_soft_closed' : 'accounting_period_closed',
      resourceType: 'accounting_periods',
      resourceId: periodRow.id,
      branchId: scope.branchId,
      newValues: {
        period: definition.label,
        branch: scope.branchName,
        version,
        report_number: reportNumber,
        net_sales: summary.sales.netSales,
        net_profit: summary.profit.netProfit,
        notes: validated.notes || null,
      },
    })

    const refreshed = await findPeriodRow(admin, scope, definition.type, definition.key)
    const snapshotState = refreshed ? await loadSnapshotState(admin, refreshed, definition) : null

    return {
      success: true,
      data: {
        period: refreshed ? mapPeriodRow(refreshed) : null,
        snapshot: snapshotState?.snapshot || null,
        readiness: buildReadiness(definition, summary, refreshed?.status || null),
      },
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: error.issues[0]?.message || 'بيانات الإقفال غير صحيحة' }
    }
    console.error('Close accounting period error:', error)
    return { success: false, error: 'تعذر إقفال الفترة، يرجى المحاولة مرة أخرى' }
  }
}

export async function reopenAccountingPeriod(input: z.infer<typeof ReopenPeriodSchema>): Promise<
  | { success: true; data: AccountingPeriodState }
  | { success: false; error: string }
> {
  const user = await requireAuth()
  if (!user.permissions.includes('accounting:reopen')) {
    return { success: false, error: 'ليس لديك صلاحية لإعادة فتح الفترة المحاسبية' }
  }

  try {
    const validated = ReopenPeriodSchema.parse(input)
    const ownBranchId = branchScope(user)
    const admin = getSupabaseAdmin()

    const { data: periodRow, error } = await admin
      .from('accounting_periods')
      .select(PERIOD_SELECT)
      .eq('id', validated.periodId)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (!periodRow) return { success: false, error: 'الفترة غير موجودة' }

    const row = periodRow as PeriodRow
    if (ownBranchId && row.branch_id !== ownBranchId) {
      return { success: false, error: 'لا يمكنك إعادة فتح فترة فرع آخر' }
    }
    if (row.status !== 'soft_closed' && row.status !== 'closed') {
      return { success: false, error: 'هذه الفترة غير مغلقة' }
    }

    const definition = parsePeriodKey(row.period_type, row.period_key)
    if (!definition) return { success: false, error: 'الفترة المحاسبية غير صحيحة' }

    const scope: ScopeResult = {
      branchId: row.branch_id,
      branchName: row.branch ? first(row.branch)?.name || 'كل الفروع' : 'كل الفروع',
    }
    const sources = await loadSources(admin, definition, scope.branchId)
    const summary = buildAccountingSummary(sources)
    const lines = buildSnapshotLines(sources, scope.branchId)
    const now = new Date().toISOString()
    const version = await nextSnapshotVersion(admin, row.id)

    await supersedeCurrentSnapshot(admin, row.id)

    const { data: snapshotRow, error: snapshotError } = await admin
      .from('accounting_period_snapshots')
      .insert({
        period_id: row.id,
        version,
        snapshot_type: 'reopen',
        cutoff_date: getRiyadhDateString(),
        ...snapshotValuesToRow(summaryToSnapshotValues(summary)),
        warnings: summary.warnings,
        source_counts: {
          invoices: sources.invoices.length,
          payments: sources.payments.length,
          expenses: sources.expenses.length,
          commissions: sources.commissions.length,
          inventoryMovements: sources.inventoryMovements.length,
          pendingCommissionTotal: summary.commissions.pendingTotal,
          pendingCommissionCount: summary.commissions.pendingCount,
          overpaidCount: summary.receivables.overpaidCount,
          paymentHistoryMismatchCount: summary.receivables.paymentHistoryMismatchCount,
        },
        closing_notes: validated.reason,
        content_hash: contentHash(definition, scope, summary, lines),
        report_number: null,
        generated_by: user.auth_user_id,
        generated_at: now,
      })
      .select('id')
      .single()
    if (snapshotError) throw new Error(snapshotError.message)

    await insertLines(admin, snapshotRow.id, lines)

    const { error: periodError } = await admin
      .from('accounting_periods')
      .update({
        status: 'reopened',
        revision: Number(row.revision || 0) + 1,
        current_snapshot_id: snapshotRow.id,
        reopened_by: user.auth_user_id,
        reopened_at: now,
        reopening_reason: validated.reason,
      })
      .eq('id', row.id)
    if (periodError) throw new Error(periodError.message)

    await logAudit({
      userId: user.staff_id,
      action: 'accounting_period_reopened',
      resourceType: 'accounting_periods',
      resourceId: row.id,
      branchId: scope.branchId,
      oldValues: { status: row.status },
      newValues: { status: 'reopened', reason: validated.reason, period: definition.label, branch: scope.branchName },
    })

    const refreshed = await findPeriodRow(admin, scope, definition.type, definition.key)
    const snapshotState = refreshed ? await loadSnapshotState(admin, refreshed, definition) : null

    return {
      success: true,
      data: {
        period: refreshed ? mapPeriodRow(refreshed) : null,
        snapshot: snapshotState?.snapshot || null,
        readiness: buildReadiness(definition, summary, refreshed?.status || null),
      },
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: error.issues[0]?.message || 'بيانات إعادة الفتح غير صحيحة' }
    }
    console.error('Reopen accounting period error:', error)
    return { success: false, error: 'تعذر إعادة فتح الفترة، يرجى المحاولة مرة أخرى' }
  }
}

export async function getAccountingSnapshots(input: z.infer<typeof AccountingPeriodSchema>): Promise<
  | { success: true; data: AccountingSnapshotListItem[] }
  | { success: false; error: string }
> {
  const user = await requireAuth()
  if (!user.permissions.includes('accounting:read')) {
    return { success: false, error: 'ليس لديك صلاحية لعرض النسخ المالية' }
  }

  try {
    const validated = AccountingPeriodSchema.parse(input)
    const resolved = await resolveInput(user, validated)
    if ('error' in resolved) return { success: false, error: resolved.error }
    const { scope, definition } = resolved

    const admin = getSupabaseAdmin()
    const periodRow = await findPeriodRow(admin, scope, definition.type, definition.key)
    if (!periodRow) return { success: true, data: [] }

    const { data, error } = await admin
      .from('accounting_period_snapshots')
      .select('id, version, snapshot_type, report_number, cutoff_date, generated_at, generated_by, closing_notes')
      .eq('period_id', periodRow.id)
      .order('version', { ascending: false })
    if (error) throw new Error(error.message)

    const rows = (data || []) as Array<{
      id: string
      version: number
      snapshot_type: AccountingSnapshotListItem['snapshotType']
      report_number: string | null
      cutoff_date: string
      generated_at: string
      generated_by: string | null
      closing_notes: string | null
    }>
    const names = await staffNames(admin, rows.map((row) => row.generated_by))

    return {
      success: true,
      data: rows.map((row) => ({
        id: row.id,
        version: Number(row.version) || 1,
        snapshotType: row.snapshot_type,
        reportNumber: row.report_number,
        cutoffDate: row.cutoff_date,
        generatedAt: row.generated_at,
        generatedByName: names.get(row.generated_by || '') || 'غير معروف',
        closingNotes: row.closing_notes,
      })),
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: error.issues[0]?.message || 'بيانات النسخ المالية غير صحيحة' }
    }
    console.error('Accounting snapshots error:', error)
    return { success: false, error: 'تعذر عرض النسخ المالية، يرجى المحاولة مرة أخرى' }
  }
}

const REPORT_TITLES: Record<AccountingPeriodType, string> = {
  month: 'التقرير الشهري',
  quarter: 'التقرير الربعي',
  year: 'التقرير السنوي',
}

export async function getAccountingReport(input: z.infer<typeof ReportSchema>): Promise<
  | { success: true; data: AccountingReportData }
  | { success: false; error: string }
> {
  const user = await requireAuth()
  if (!user.permissions.includes('accounting:reports')) {
    return { success: false, error: 'ليس لديك صلاحية لإصدار تقارير المحاسبة' }
  }

  try {
    const validated = ReportSchema.parse(input)
    const resolved = await resolveInput(user, validated)
    if ('error' in resolved) return { success: false, error: resolved.error }
    const { scope, definition } = resolved

    const admin = getSupabaseAdmin()
    const contact = await getContactInfo()
    const periodRow = await findPeriodRow(admin, scope, definition.type, definition.key)

    let summary: AccountingSummary
    let lines: AccountingSnapshotLine[]
    let snapshot: AccountingSnapshotRecord | null = null
    let statusLabel = 'بيانات حية'
    let reportNumber = `LIVE-${definition.type === 'month' ? 'M' : definition.type === 'quarter' ? 'Q' : 'Y'}-${definition.key}`
    let generatedByName = user.name
    let generatedAt = new Date().toISOString()
    let closingNotes: string | null = null
    let closedByName: string | null = null
    let closedAt: string | null = null

    if (validated.snapshotId && periodRow) {
      const { data: snapshotRow, error } = await admin
        .from('accounting_period_snapshots')
        .select(SNAPSHOT_SELECT)
        .eq('id', validated.snapshotId)
        .eq('period_id', periodRow.id)
        .maybeSingle()
      if (error) throw new Error(error.message)
      if (!snapshotRow) return { success: false, error: 'النسخة المالية غير موجودة' }

      const row = snapshotRow as SnapshotRow
      const names = await staffNames(admin, [row.generated_by])
      const snapshotLines = await loadLines(admin, row.id)
      const mapped = mapSnapshotRow(row, definition, snapshotLines, names.get(row.generated_by || '') || 'غير معروف')
      summary = mapped.summary
      lines = snapshotLines
      snapshot = mapped.snapshot
      statusLabel = row.snapshot_type === 'final_close' ? 'مقفل نهائياً' : row.snapshot_type === 'soft_close' ? 'مقفل مبدئياً' : row.snapshot_type === 'reopen' ? 'بعد إعادة الفتح' : 'معاينة'
      reportNumber = row.report_number || `SNP-${definition.key}-v${row.version}`
      generatedByName = mapped.snapshot.generatedByName
      generatedAt = row.generated_at
      closingNotes = row.closing_notes
      closedByName = names.get(row.generated_by || '') || null
      closedAt = row.generated_at
    } else {
      const sources = await loadSources(admin, definition, scope.branchId)
      summary = buildAccountingSummary(sources)
      lines = buildSnapshotLines(sources, scope.branchId).map((line, index) => ({ ...line, id: `live-${index}` }))
    }

    return {
      success: true,
      data: {
        reportNumber,
        reportTitle: REPORT_TITLES[definition.type],
        statusLabel,
        generatedAt,
        generatedByName,
        companyName: 'عنوان الحماية',
        companyPhone: contact.phone || null,
        companyEmail: null,
        branchName: scope.branchName,
        periodLabel: definition.label,
        periodTypeLabel: definition.type === 'month' ? 'شهري' : definition.type === 'quarter' ? 'ربع سنوي' : 'سنوي',
        startDate: definition.startDate,
        endDate: definition.endDate,
        currencyLabel: 'ر.س',
        summary,
        lines,
        closingNotes,
        closedByName,
        closedAt,
        snapshotId: snapshot?.id || null,
      },
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: error.issues[0]?.message || 'بيانات التقرير غير صحيحة' }
    }
    console.error('Accounting report error:', error)
    return { success: false, error: 'تعذر إنشاء التقرير، يرجى المحاولة مرة أخرى' }
  }
}
