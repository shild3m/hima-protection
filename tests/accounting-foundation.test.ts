import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getMonthPeriod,
  getPeriodUtcRange,
  getQuarterPeriod,
  getYearPeriod,
  parsePeriodKey,
} from '../src/lib/accounting/period'
import { buildAccountingSummary } from '../src/lib/accounting/summary'
import type { AccountingSummaryInput } from '../src/lib/accounting/types'

test('builds Arabic month, quarter and year period definitions', () => {
  assert.deepEqual(getMonthPeriod(2026, 12), {
    type: 'month',
    key: '2026-12',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    label: 'ديسمبر 2026',
  })
  assert.deepEqual(getQuarterPeriod(2026, 4), {
    type: 'quarter',
    key: '2026-Q4',
    startDate: '2026-10-01',
    endDate: '2026-12-31',
    label: 'الربع الرابع 2026',
  })
  assert.deepEqual(getYearPeriod(2026), {
    type: 'year',
    key: '2026',
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    label: 'السنة 2026',
  })
  assert.equal(parsePeriodKey('month', '2026-13'), null)
})

test('uses Riyadh boundaries with inclusive start and exclusive end', () => {
  const period = getMonthPeriod(2026, 12)!
  const range = getPeriodUtcRange(period)
  assert.equal(range.startUtc.toISOString(), '2026-11-30T21:00:00.000Z')
  assert.equal(range.endUtcExclusive.toISOString(), '2026-12-31T21:00:00.000Z')
})

test('calculates sales, collections, receivables, expenses, commissions and profit', () => {
  const input: AccountingSummaryInput = {
    period: getMonthPeriod(2026, 12)!,
    invoices: [
      {
        id: 'invoice-1',
        invoice_number: 'INV-1',
        branch_id: 'branch-1',
        status: 'partially_paid',
        subtotal: 1000,
        discount: 0,
        tax_amount: 0,
        total: 1000,
        paid_amount: 400,
        created_at: '2026-12-02T09:00:00+03:00',
        issued_at: '2026-12-02T09:00:00+03:00',
        updated_at: '2026-12-10T09:00:00+03:00',
        customer: { full_name: 'عميل أول' },
      },
      {
        id: 'invoice-2',
        invoice_number: 'INV-2',
        branch_id: 'branch-1',
        status: 'issued',
        subtotal: 500,
        discount: 0,
        tax_amount: 0,
        total: 500,
        paid_amount: 200,
        created_at: '2026-12-05T09:00:00+03:00',
        issued_at: '2026-12-05T09:00:00+03:00',
        updated_at: '2026-12-20T09:00:00+03:00',
        customer: { full_name: 'عميل ثان' },
      },
      {
        id: 'draft-1',
        invoice_number: 'INV-DRAFT',
        branch_id: 'branch-1',
        status: 'draft',
        subtotal: 200,
        discount: 0,
        tax_amount: 0,
        total: 200,
        paid_amount: 0,
        created_at: '2026-12-03T09:00:00+03:00',
        issued_at: null,
        updated_at: '2026-12-03T09:00:00+03:00',
        customer: { full_name: 'مسودة' },
      },
      {
        id: 'refund-1',
        invoice_number: 'INV-OLD',
        branch_id: 'branch-1',
        status: 'refunded',
        subtotal: 300,
        discount: 0,
        tax_amount: 0,
        total: 300,
        paid_amount: 300,
        created_at: '2026-11-20T09:00:00+03:00',
        issued_at: '2026-11-20T09:00:00+03:00',
        updated_at: '2026-12-15T09:00:00+03:00',
        refund_date: '2026-12-15T09:00:00+03:00',
        customer: { full_name: 'عميل مسترد' },
      },
    ],
    payments: [
      {
        id: 'payment-1',
        invoice_id: 'invoice-1',
        branch_id: 'branch-1',
        amount: 400,
        payment_method: 'cash',
        paid_at: '2026-12-10T10:00:00+03:00',
        created_at: '2026-12-10T10:00:00+03:00',
      },
      {
        id: 'payment-2',
        invoice_id: 'invoice-2',
        branch_id: 'branch-1',
        amount: 200,
        payment_method: 'card',
        paid_at: '2026-12-20T10:00:00+03:00',
        created_at: '2026-12-20T10:00:00+03:00',
      },
      {
        id: 'payment-old-refund',
        invoice_id: 'refund-1',
        branch_id: 'branch-1',
        amount: 300,
        payment_method: 'cash',
        paid_at: '2026-11-21T10:00:00+03:00',
        created_at: '2026-11-21T10:00:00+03:00',
      },
    ],
    expenses: [
      {
        id: 'expense-1',
        title: 'مصروف يدوي',
        branch_id: 'branch-1',
        amount: 100,
        expense_date: '2026-12-05',
        category: 'general',
        source_type: null,
        inventory_transaction_id: null,
        notes: null,
      },
      {
        id: 'expense-2',
        title: 'تالف',
        branch_id: 'branch-1',
        amount: 50,
        expense_date: '2026-12-12',
        category: 'waste',
        source_type: 'inventory_transaction',
        inventory_transaction_id: 'tx-waste',
        notes: null,
      },
    ],
    commissions: [
      {
        id: 'commission-1',
        dealer_id: 'dealer-1',
        branch_id: 'branch-1',
        calculated_amount: 100,
        status: 'approved',
        approved_at: '2026-12-10T12:00:00+03:00',
        paid_at: null,
        created_at: '2026-12-01T12:00:00+03:00',
      },
      {
        id: 'commission-2',
        dealer_id: 'dealer-1',
        branch_id: 'branch-1',
        calculated_amount: 50,
        status: 'paid',
        approved_at: '2026-12-10T12:00:00+03:00',
        paid_at: '2026-12-20T12:00:00+03:00',
        created_at: '2026-12-01T12:00:00+03:00',
      },
      {
        id: 'commission-3',
        dealer_id: 'dealer-1',
        branch_id: 'branch-1',
        calculated_amount: 30,
        status: 'pending',
        approved_at: null,
        paid_at: null,
        created_at: '2026-12-01T12:00:00+03:00',
      },
    ],
    inventoryMovements: [
      {
        id: 'usage-old',
        material_id: 'material-1',
        branch_id: 'branch-1',
        quantity: -2,
        type: 'usage',
        reference_type: 'invoice',
        reference_id: 'refund-1',
        unit_cost: 20,
        total_cost: 40,
        created_at: '2026-11-20T09:00:00+03:00',
        notes: null,
      },
      {
        id: 'return-refund',
        material_id: 'material-1',
        branch_id: 'branch-1',
        quantity: 2,
        type: 'return',
        reference_type: 'invoice',
        reference_id: 'refund-1',
        unit_cost: 0,
        total_cost: 0,
        created_at: '2026-12-15T09:00:00+03:00',
        notes: null,
      },
    ],
  }

  const summary = buildAccountingSummary(input)
  assert.equal(summary.sales.netSalesBeforeRefunds, 1500)
  assert.equal(summary.sales.refundNetSales, 300)
  assert.equal(summary.sales.netSales, 1200)
  assert.equal(summary.collections.total, 600)
  assert.equal(summary.collections.refundPayableTotal, 300)
  assert.equal(summary.receivables.total, 900)
  assert.equal(summary.expenses.grossTotal, 150)
  assert.equal(summary.expenses.inventoryCostReversalTotal, 40)
  assert.equal(summary.expenses.netTotal, 110)
  assert.equal(summary.commissions.approvedTotal, 150)
  assert.equal(summary.commissions.paidTotal, 50)
  assert.equal(summary.commissions.pendingTotal, 30)
  assert.equal(summary.profit.netProfit, 940)
  assert.equal(summary.profit.netCashFlow, 400)
  assert.equal(summary.warnings.some((warning) => warning.code === 'DRAFT_INVOICES_EXCLUDED'), true)
  assert.equal(summary.warnings.some((warning) => warning.code === 'REFUND_REVIEW_REQUIRED'), true)
})

test('returns zero totals and the empty period for no records', () => {
  const summary = buildAccountingSummary({
    period: getMonthPeriod(2026, 1)!,
    invoices: [],
    payments: [],
    expenses: [],
    commissions: [],
    inventoryMovements: [],
  })
  assert.equal(summary.sales.netSales, 0)
  assert.equal(summary.collections.total, 0)
  assert.equal(summary.receivables.total, 0)
  assert.equal(summary.expenses.netTotal, 0)
  assert.equal(summary.profit.netProfit, 0)
})
