'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import PageHeader from '@/components/admin/PageHeader'
import PageToolbar from '@/components/admin/PageToolbar'
import SelectList, { type SelectOption } from '@/components/ui/SelectList'
import {
  FaBalanceScale,
  FaChartLine,
  FaListUl,
  FaLock,
  FaFileInvoiceDollar,
  FaSync,
  FaExclamationTriangle,
  FaCheckCircle,
  FaInfoCircle,
  FaPrint,
  FaUnlockAlt,
  FaCalendarCheck,
  FaArrowUp,
  FaArrowDown,
} from 'react-icons/fa'
import {
  getCurrentPeriod,
  getMonthPeriod,
  getQuarterPeriod,
  getYearPeriod,
  type AccountingPeriodType,
} from '@/lib/accounting/period'
import {
  PERIOD_STATUS_LABELS,
  SNAPSHOT_TYPE_LABELS,
  commissionStatusLabel,
  expenseCategoryLabel,
  invoiceStatusLabel,
  paymentMethodLabel,
} from '@/lib/accounting/labels'
import type {
  AccountingLedgerResult,
  AccountingOverviewResult,
  AccountingReportData,
  AccountingSnapshotListItem,
} from '@/lib/accounting/types'

type TabKey = 'overview' | 'movements' | 'periods' | 'report'
type MovementKind = 'invoices' | 'payments' | 'expenses' | 'commissions'
type Notification = { type: 'success' | 'error'; message: string } | null

interface BranchOption {
  id: string
  name: string
}

function fmt(amount: number): string {
  return new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)
}

function money(amount: number): string {
  return `${fmt(amount)} ر.س`
}

function buildPeriodOptions(type: AccountingPeriodType): SelectOption[] {
  const current = getCurrentPeriod(type)
  if (!current) return []
  const options: SelectOption[] = []
  const now = new Date()
  const cursorYear = Number(current.key.slice(0, 4))

  if (type === 'month') {
    for (let offset = 0; offset < 24; offset += 1) {
      const date = new Date(now.getFullYear(), now.getMonth() - offset, 1)
      const period = getMonthPeriod(date.getFullYear(), date.getMonth() + 1)
      if (period) options.push({ value: period.key, label: period.label })
    }
  } else if (type === 'quarter') {
    const currentQuarter = Math.floor(Number(current.key.slice(-1)))
    for (let offset = 0; offset < 12; offset += 1) {
      const absolute = (cursorYear * 4 + currentQuarter - 1) - offset
      const year = Math.floor(absolute / 4)
      const quarter = (absolute % 4) + 1
      const period = getQuarterPeriod(year, quarter)
      if (period) options.push({ value: period.key, label: period.label })
    }
  } else {
    for (let offset = 0; offset < 6; offset += 1) {
      const period = getYearPeriod(cursorYear - offset)
      if (period) options.push({ value: period.key, label: period.label })
    }
  }

  return options
}

const TABS: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
  { key: 'overview', label: 'النظرة العامة', icon: <FaChartLine /> },
  { key: 'movements', label: 'الحركات المالية', icon: <FaListUl /> },
  { key: 'periods', label: 'الفترات والإقفال', icon: <FaLock /> },
  { key: 'report', label: 'التقارير', icon: <FaFileInvoiceDollar /> },
]

const MOVEMENT_KINDS: Array<{ key: MovementKind; label: string }> = [
  { key: 'invoices', label: 'الفواتير' },
  { key: 'payments', label: 'الدفعات' },
  { key: 'expenses', label: 'المصروفات' },
  { key: 'commissions', label: 'العمولات' },
]

function StatCard({
  label,
  amount,
  hint,
  tone = 'default',
  icon,
}: {
  label: string
  amount: string
  hint?: string
  tone?: 'default' | 'positive' | 'negative' | 'attention'
  icon: React.ReactNode
}) {
  const toneClasses = {
    default: 'text-[#111214]',
    positive: 'text-[#059669]',
    negative: 'text-[#C4121A]',
    attention: 'text-[#B45309]',
  }[tone]

  return (
    <div className="bg-white border border-[#E7E8EA] rounded-2xl p-4 shadow-sm">
      <div className="flex items-center gap-2 mb-2">
        <span className="w-8 h-8 rounded-lg bg-[#F7F7F5] text-[#DC2626] flex items-center justify-center shrink-0">
          {icon}
        </span>
        <span className="text-[11px] font-bold text-[#62666D] leading-tight">{label}</span>
      </div>
      <div className={`text-lg sm:text-xl font-black ${toneClasses}`} dir="rtl">{amount}</div>
      {hint && <div className="text-[11px] text-[#9CA3AF] font-bold mt-1">{hint}</div>}
    </div>
  )
}

function InfoRow({ label, amount, strong = false, muted = false }: { label: string; amount: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className={`flex items-center justify-between py-2 ${strong ? 'border-t-2 border-[#111214] mt-1 pt-2.5' : 'border-b border-[#F1F2F3]'}`}>
      <span className={`text-xs ${strong ? 'font-black text-[#111214]' : muted ? 'text-[#9CA3AF] font-bold' : 'text-[#62666D] font-bold'}`}>{label}</span>
      <span className={`text-xs ${strong ? 'font-black text-[#C4121A]' : 'font-black text-[#111214]'}`}>{amount}</span>
    </div>
  )
}

function Card({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="bg-white border border-[#E7E8EA] rounded-2xl shadow-sm overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[#E7E8EA] bg-[#FCFCFB]">
        <h2 className="text-sm font-black text-[#111214]">{title}</h2>
        {action}
      </div>
      <div className="px-4 sm:px-5 py-4">{children}</div>
    </div>
  )
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="py-10 text-center text-xs font-bold text-[#9CA3AF]">{message}</div>
  )
}

export default function AccountingManager({
  initialOverview,
  initialBranches,
  canClose,
  canReopen,
  canReport,
  isSuperAdmin,
}: {
  initialOverview?: AccountingOverviewResult
  initialBranches?: BranchOption[]
  canClose: boolean
  canReopen: boolean
  canReport: boolean
  isSuperAdmin: boolean
}) {
  const skipInitialOverview = useRef(initialOverview !== undefined)

  const [periodType, setPeriodType] = useState<AccountingPeriodType>('month')
  const [periodKey, setPeriodKey] = useState<string>(() => getCurrentPeriod('month')?.key || '')
  const [branchId, setBranchId] = useState<string>('')
  const [tab, setTab] = useState<TabKey>('overview')
  const [movementKind, setMovementKind] = useState<MovementKind>('invoices')

  const [overview, setOverview] = useState<AccountingOverviewResult | null>(initialOverview || null)
  const [ledger, setLedger] = useState<AccountingLedgerResult | null>(null)
  const [snapshots, setSnapshots] = useState<AccountingSnapshotListItem[]>([])
  const [report, setReport] = useState<AccountingReportData | null>(null)
  const [reportSource, setReportSource] = useState<string>('live')

  const [loadingOverview, setLoadingOverview] = useState(!initialOverview)
  const [loadingLedger, setLoadingLedger] = useState(false)
  const [loadingSnapshots, setLoadingSnapshots] = useState(false)
  const [loadingReport, setLoadingReport] = useState(false)
  const [acting, setActing] = useState(false)
  const [notification, setNotification] = useState<Notification>(null)

  const [action, setAction] = useState<'soft' | 'final' | 'reopen' | null>(null)
  const [actionText, setActionText] = useState('')

  const branches = initialBranches || []
  const periodOptions = buildPeriodOptions(periodType)
  const periodLabel = periodOptions.find((option) => option.value === periodKey)?.label || periodKey

  const branchOptions: SelectOption[] = [
    { value: 'all', label: 'كل الفروع' },
    ...branches.map((branch) => ({ value: branch.id, label: branch.name })),
  ]

  const showNotification = useCallback((next: Notification) => {
    setNotification(next)
  }, [])

  useEffect(() => {
    if (!notification) return
    const timer = setTimeout(() => setNotification(null), 5000)
    return () => clearTimeout(timer)
  }, [notification])

  const fetchOverview = useCallback(async () => {
    try {
      setLoadingOverview(true)
      const { getAccountingOverview } = await import('@/app/actions/accounting')
      const result = await getAccountingOverview({ periodType, periodKey, branchId: branchId || null })
      if (result.success) setOverview(result.data)
      else showNotification({ type: 'error', message: result.error })
    } catch {
      showNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
    } finally {
      setLoadingOverview(false)
    }
  }, [periodType, periodKey, branchId, showNotification])

  useEffect(() => {
    if (skipInitialOverview.current) {
      skipInitialOverview.current = false
      return
    }
    fetchOverview()
  }, [fetchOverview])

  const fetchLedger = useCallback(async () => {
    try {
      setLoadingLedger(true)
      const { getAccountingLedger } = await import('@/app/actions/accounting')
      const result = await getAccountingLedger({ periodType, periodKey, branchId: branchId || null })
      if (result.success) setLedger(result.data)
      else showNotification({ type: 'error', message: result.error })
    } catch {
      showNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
    } finally {
      setLoadingLedger(false)
    }
  }, [periodType, periodKey, branchId, showNotification])

  const skipInitialLedger = useRef(true)

  useEffect(() => {
    if (skipInitialLedger.current) {
      skipInitialLedger.current = false
      return
    }
    fetchLedger()
  }, [tab, fetchLedger])

  const fetchSnapshots = useCallback(async () => {
    try {
      setLoadingSnapshots(true)
      const { getAccountingSnapshots } = await import('@/app/actions/accounting')
      const result = await getAccountingSnapshots({ periodType, periodKey, branchId: branchId || null })
      if (result.success) {
        setSnapshots(result.data)
        setReportSource((current) => (current === 'live' || result.data.some((item) => item.id === current) ? current : 'live'))
      } else {
        showNotification({ type: 'error', message: result.error })
      }
    } catch {
      showNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
    } finally {
      setLoadingSnapshots(false)
    }
  }, [periodType, periodKey, branchId, showNotification])

  const skipInitialSnapshots = useRef(true)

  useEffect(() => {
    if (skipInitialSnapshots.current) {
      skipInitialSnapshots.current = false
      return
    }
    fetchSnapshots()
  }, [tab, fetchSnapshots])

  const fetchReport = useCallback(async () => {
    try {
      setLoadingReport(true)
      const { getAccountingReport } = await import('@/app/actions/accounting')
      const result = await getAccountingReport({
        periodType,
        periodKey,
        branchId: branchId || null,
        snapshotId: reportSource === 'live' ? null : reportSource,
      })
      if (result.success) setReport(result.data)
      else showNotification({ type: 'error', message: result.error })
    } catch {
      showNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
    } finally {
      setLoadingReport(false)
    }
  }, [periodType, periodKey, branchId, reportSource, showNotification])

  const skipInitialReport = useRef(true)

  useEffect(() => {
    if (skipInitialReport.current) {
      skipInitialReport.current = false
      return
    }
    fetchReport()
  }, [tab, reportSource, fetchReport])

  const runPeriodAction = useCallback(async () => {
    if (!action) return
    setActing(true)
    try {
      const { closeAccountingPeriod, reopenAccountingPeriod } = await import('@/app/actions/accounting')
      const result = action === 'reopen'
        ? await reopenAccountingPeriod({ periodId: overview?.state.period?.id || '', reason: actionText.trim() })
        : await closeAccountingPeriod({
            periodType,
            periodKey,
            branchId: branchId || null,
            mode: action,
            notes: actionText.trim() || undefined,
          })

      if (!result.success) {
        showNotification({ type: 'error', message: result.error })
        return
      }

      showNotification({
        type: 'success',
        message: action === 'reopen' ? 'تمت إعادة فتح الفترة' : action === 'soft' ? 'تم الإقفال المبدئي للفترة' : 'تم الإقفال النهائي للفترة',
      })
      setAction(null)
      setActionText('')
      skipInitialOverview.current = false
      await fetchOverview()
      await fetchSnapshots()
    } catch {
      showNotification({ type: 'error', message: 'حدث خطأ غير متوقع' })
    } finally {
      setActing(false)
    }
  }, [action, actionText, overview, periodType, periodKey, branchId, fetchOverview, fetchSnapshots, showNotification])

  const state = overview?.state || null
  const readiness = state?.readiness || null
  const summary = overview?.summary || null
  const periodStatus = state?.period?.status || 'open'
  const currentSnapshot = state?.snapshot || null

  const canRunClose = canClose && !!readiness
  const closeDisabled = acting || !canRunClose

  const reportUrl = `/admin/accounting/report?periodType=${encodeURIComponent(periodType)}&periodKey=${encodeURIComponent(periodKey)}${branchId ? `&branchId=${encodeURIComponent(branchId)}` : ''}${reportSource !== 'live' ? `&snapshotId=${encodeURIComponent(reportSource)}` : ''}`

  const movementTotal = ledger
    ? movementKind === 'invoices'
      ? ledger.invoices.reduce((sum, row) => sum + row.total, 0)
      : movementKind === 'payments'
        ? ledger.payments.reduce((sum, row) => sum + row.amount, 0)
        : movementKind === 'expenses'
          ? ledger.expenses.reduce((sum, row) => sum + row.amount, 0)
          : ledger.commissions.reduce((sum, row) => sum + row.amount, 0)
    : 0

  return (
    <div className="space-y-4 sm:space-y-6">
      {notification && (
        <div className={`p-3 rounded-xl border text-sm font-bold ${
          notification.type === 'success'
            ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]'
            : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
        }`}>
          {notification.type === 'success' ? <FaCheckCircle className="inline ml-2" /> : <FaExclamationTriangle className="inline ml-2" />}
          {notification.message}
        </div>
      )}

      <PageHeader
        breadcrumb="الرئيسية › المحاسبة"
        title="المحاسبة"
        description="مبيعات وتحصيل ومصروفات وعمولات مع الإقفال الشهري والربعي والسنوي"
        icon={<FaBalanceScale className="text-white text-lg" />}
        action={
          <button
            onClick={() => { skipInitialOverview.current = false; fetchOverview() }}
            disabled={loadingOverview}
            className="h-11 px-4 rounded-xl border border-[#E7E8EA] bg-white text-sm font-bold text-[#62666D] hover:text-[#111214] hover:border-[#DC2626]/40 transition-all inline-flex items-center gap-2 disabled:opacity-60"
          >
            <FaSync className={`text-xs ${loadingOverview ? 'animate-spin' : ''}`} />
            تحديث
          </button>
        }
      />

      <PageToolbar>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {isSuperAdmin && (
            <div>
              <label className="block text-[11px] font-bold text-[#62666D] mb-1.5">الفرع</label>
              <SelectList
                value={branchId || 'all'}
                onChange={(value) => setBranchId(value === 'all' ? '' : value)}
                options={branchOptions}
                ariaLabel="اختيار الفرع"
                icon={<FaCalendarCheck className="text-xs" />}
              />
            </div>
          )}
          <div>
            <label className="block text-[11px] font-bold text-[#62666D] mb-1.5">نوع الفترة</label>
            <SelectList
              value={periodType}
              onChange={(value) => {
                const next = value as AccountingPeriodType
                setPeriodType(next)
                setPeriodKey(getCurrentPeriod(next)?.key || '')
              }}
              options={[
                { value: 'month', label: 'شهري' },
                { value: 'quarter', label: 'كل 3 أشهر' },
                { value: 'year', label: 'سنوي' },
              ]}
              ariaLabel="نوع الفترة المحاسبية"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#62666D] mb-1.5">الفترة</label>
            <SelectList
              value={periodKey}
              onChange={setPeriodKey}
              options={periodOptions}
              ariaLabel="اختيار الفترة المحاسبية"
              searchable={periodOptions.length > 8}
              searchPlaceholder="ابحث عن الفترة"
            />
          </div>
        </div>
      </PageToolbar>

      {/* Tabs */}
      <div className="bg-white border border-[#E7E8EA] rounded-2xl shadow-sm p-1.5 flex flex-wrap gap-1.5 overflow-x-auto">
        {TABS.map((item) => {
          const active = tab === item.key
          return (
            <button
              key={item.key}
              onClick={() => setTab(item.key)}
              className={`flex-1 min-w-[140px] h-11 rounded-xl text-xs sm:text-sm font-black transition-all inline-flex items-center justify-center gap-2 ${
                active
                  ? 'bg-gradient-to-l from-[#DC2626] to-[#9B1B30] text-white shadow-sm'
                  : 'text-[#62666D] hover:bg-[#F7F7F5] hover:text-[#111214]'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          )
        })}
      </div>

      {!overview && loadingOverview && (
        <div className="bg-white border border-[#E7E8EA] rounded-2xl p-10 text-center text-xs font-bold text-[#9CA3AF]">
          جارٍ تحميل البيانات المحاسبية
        </div>
      )}

      {overview && summary && tab === 'overview' && (
        <div className="space-y-4 sm:space-y-6">
          {summary.warnings.length > 0 && (
            <div className="space-y-2">
              {summary.warnings.map((warning) => (
                <div
                  key={warning.code}
                  className={`flex items-start gap-2 p-3 rounded-xl border text-xs font-bold ${
                    warning.severity === 'error'
                      ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                      : warning.severity === 'warning'
                        ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                        : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1D4ED8]'
                  }`}
                >
                  {warning.severity === 'info' ? <FaInfoCircle className="mt-0.5 shrink-0" /> : <FaExclamationTriangle className="mt-0.5 shrink-0" />}
                  <span>{warning.message}{warning.count > 1 ? ` (${warning.count})` : ''}</span>
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard
              label="صافي المبيعات"
              amount={money(summary.sales.netSales)}
              hint={`${summary.sales.invoiceCount} فاتورة · خصم ${fmt(summary.sales.discountTotal)}`}
              icon={<FaArrowUp className="text-xs" />}
            />
            <StatCard
              label="إجمالي التحصيل"
              amount={money(summary.collections.total)}
              hint={`${summary.collections.paymentCount} دفعة`}
              tone="positive"
              icon={<FaArrowUp className="text-xs" />}
            />
            <StatCard
              label="المتبقي على العملاء"
              amount={money(summary.receivables.total)}
              hint={`${summary.receivables.invoiceCount} فاتورة`}
              tone="attention"
              icon={<FaArrowDown className="text-xs" />}
            />
            <StatCard
              label="صافي المصروفات"
              amount={money(summary.expenses.netTotal)}
              hint={`${summary.expenses.count} مصروف`}
              tone="negative"
              icon={<FaArrowDown className="text-xs" />}
            />
            <StatCard
              label="العمولات المعتمدة"
              amount={money(summary.commissions.approvedTotal)}
              hint={`مدفوعة ${money(summary.commissions.paidTotal)}`}
              tone="negative"
              icon={<FaArrowDown className="text-xs" />}
            />
            <StatCard
              label="صافي الربح"
              amount={money(summary.profit.netProfit)}
              hint={`الهامش ${fmt(summary.profit.marginPercent)}%`}
              tone={summary.profit.netProfit >= 0 ? 'positive' : 'negative'}
              icon={<FaChartLine className="text-xs" />}
            />
            <StatCard
              label="صافي التدفق النقدي"
              amount={money(summary.profit.netCashFlow)}
              hint="التحصيل ناقص المصروفات والعمولات المدفوعة"
              tone={summary.profit.netCashFlow >= 0 ? 'positive' : 'negative'}
              icon={<FaChartLine className="text-xs" />}
            />
            <StatCard
              label="حالة الفترة"
              amount={PERIOD_STATUS_LABELS[periodStatus] || periodStatus}
              hint={currentSnapshot?.reportNumber ? `رقم التقرير ${currentSnapshot.reportNumber}` : 'لا توجد نسخة مالية بعد'}
              icon={<FaLock className="text-xs" />}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card title="المبيعات">
              <InfoRow label="إجمالي المبيعات" amount={money(summary.sales.grossTotal)} />
              <InfoRow label="الخصومات" amount={`-${fmt(summary.sales.discountTotal)}`} />
              <InfoRow label="الضريبة" amount={money(summary.sales.taxTotal)} />
              <InfoRow label="الاستردادات" amount={`-${fmt(summary.sales.refundTotal)}`} />
              <InfoRow label="صافي المبيعات" amount={money(summary.sales.netSales)} strong />
              <InfoRow label="فواتير مستردة" amount={String(summary.sales.refundedInvoiceCount)} muted />
            </Card>

            <Card title="التحصيل حسب طريقة الدفع">
              {summary.collections.byMethod.length > 0 ? summary.collections.byMethod.map((method) => (
                <InfoRow key={method.key} label={`${method.label} (${method.count})`} amount={money(method.total)} />
              )) : <EmptyState message="لا يوجد تحصيل خلال الفترة" />}
              <InfoRow label="مبالغ مستردة للعملاء" amount={money(summary.collections.refundPayableTotal)} muted />
              <InfoRow label="إجمالي التحصيل" amount={money(summary.collections.total)} strong />
            </Card>

            <Card title="المصروفات حسب التصنيف">
              {summary.expenses.byCategory.length > 0 ? summary.expenses.byCategory.map((category) => (
                <InfoRow key={category.key} label={`${category.label} (${category.count})`} amount={money(category.total)} />
              )) : <EmptyState message="لا توجد مصروفات خلال الفترة" />}
              <InfoRow label="إجمالي المصروفات" amount={money(summary.expenses.grossTotal)} />
              <InfoRow label="عكس تكلفة المخزون" amount={`-${fmt(summary.expenses.inventoryCostReversalTotal)}`} />
              <InfoRow label="صافي المصروفات" amount={money(summary.expenses.netTotal)} strong />
            </Card>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card title="أعمار المبالغ المستحقة">
              <div className="overflow-x-auto">
                <table className="w-full text-xs min-w-[380px]">
                  <thead>
                    <tr className="bg-[#FA0F20] text-white">
                      <th className="text-right px-3 py-2.5 font-bold">الفئة</th>
                      <th className="px-3 py-2.5 font-bold w-20">العدد</th>
                      <th className="px-3 py-2.5 font-bold w-28">المبلغ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.receivables.aging.map((bucket) => (
                      <tr key={bucket.key} className="border-b border-[#F1F2F3]">
                        <td className="px-3 py-2.5 font-bold text-[#62666D]">{bucket.label}</td>
                        <td className="px-3 py-2.5 text-center font-bold">{bucket.count}</td>
                        <td className="px-3 py-2.5 font-black text-left">{fmt(bucket.total)}</td>
                      </tr>
                    ))}
                    <tr className="bg-[#FAFAF9]">
                      <td className="px-3 py-2.5 font-black">الإجمالي</td>
                      <td className="px-3 py-2.5 text-center font-black">{summary.receivables.invoiceCount}</td>
                      <td className="px-3 py-2.5 font-black text-left text-[#C4121A]">{fmt(summary.receivables.total)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>

            <Card title="مراجعات الإقفال">
              {readiness ? (
                <ul className="space-y-2">
                  {readiness.checks.map((check) => (
                    <li
                      key={check.code}
                      className={`flex items-start gap-2 p-2.5 rounded-lg border text-xs ${
                        check.status === 'error'
                          ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                          : check.status === 'warning'
                            ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                            : check.status === 'info'
                              ? 'bg-[#F9FAFB] border-[#E7E8EA] text-[#62666D]'
                              : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]'
                      }`}
                    >
                      {check.status === 'pass' ? <FaCheckCircle className="mt-0.5 shrink-0" />
                        : check.status === 'error' || check.status === 'warning' ? <FaExclamationTriangle className="mt-0.5 shrink-0" />
                          : <FaInfoCircle className="mt-0.5 shrink-0" />}
                      <span>
                        <span className="font-black">{check.label}: </span>
                        {check.message}
                        {check.detail ? ` (${check.detail})` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : <EmptyState message="لا توجد مراجعات" />}
            </Card>
          </div>
        </div>
      )}

      {tab === 'movements' && (
        <div className="space-y-4">
          <div className="bg-white border border-[#E7E8EA] rounded-2xl shadow-sm px-4 sm:px-5 py-4">
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
              <div>
                <label className="block text-[11px] font-bold text-[#62666D] mb-1.5">نوع الحركة</label>
                <SelectList
                  value={movementKind}
                  onChange={(value) => setMovementKind(value as MovementKind)}
                  options={MOVEMENT_KINDS.map((kind) => ({ value: kind.key, label: kind.label }))}
                  ariaLabel="نوع الحركة المالية"
                />
              </div>
              <div className="text-left">
                <div className="text-[11px] font-bold text-[#9CA3AF]">إجمالي المعروض</div>
                <div className="text-lg font-black text-[#111214]">{fmt(movementTotal)} <span className="text-xs text-[#62666D]">ر.س</span></div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E7E8EA] rounded-2xl shadow-sm overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-[#E7E8EA] bg-[#FCFCFB] flex items-center justify-between gap-3">
              <h2 className="text-sm font-black text-[#111214]">
                {MOVEMENT_KINDS.find((kind) => kind.key === movementKind)?.label} · {periodLabel}
              </h2>
              <span className="text-[11px] font-bold text-[#9CA3AF]">{overview?.branchName || 'كل الفروع'}</span>
            </div>

            {loadingLedger ? (
              <EmptyState message="جارٍ تحميل الحركات" />
            ) : !ledger ? (
              <EmptyState message="تعذر تحميل الحركات" />
            ) : (
              <div className="overflow-x-auto">
                {movementKind === 'invoices' && (
                  ledger.invoices.length === 0 ? <EmptyState message="لا توجد فواتير خلال الفترة" /> : (
                    <table className="w-full text-xs min-w-[720px]">
                      <thead>
                        <tr className="bg-[#FA0F20] text-white">
                          <th className="text-right px-4 py-2.5 font-bold">رقم الفاتورة</th>
                          <th className="text-right px-4 py-2.5 font-bold">العميل</th>
                          <th className="text-right px-4 py-2.5 font-bold">التاريخ</th>
                          <th className="text-right px-4 py-2.5 font-bold">الحالة</th>
                          <th className="px-4 py-2.5 font-bold">الإجمالي</th>
                          <th className="px-4 py-2.5 font-bold">المدفوع</th>
                          <th className="px-4 py-2.5 font-bold">المتبقي</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ledger.invoices.map((row) => (
                          <tr key={row.id} className="border-b border-[#F1F2F3] hover:bg-[#FAFAF9]">
                            <td className="px-4 py-2.5 font-black" dir="ltr">{row.invoiceNumber}</td>
                            <td className="px-4 py-2.5 font-bold text-[#62666D]">{row.customerName}</td>
                            <td className="px-4 py-2.5 text-[#9CA3AF] font-bold">{row.issuedDate}</td>
                            <td className="px-4 py-2.5 font-bold">{invoiceStatusLabel(row.status)}</td>
                            <td className="px-4 py-2.5 font-black text-left">{fmt(row.total)}</td>
                            <td className="px-4 py-2.5 text-[#059669] font-bold text-left">{fmt(row.paid)}</td>
                            <td className="px-4 py-2.5 text-[#C4121A] font-bold text-left">{fmt(row.outstanding)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )
                )}

                {movementKind === 'payments' && (
                  ledger.payments.length === 0 ? <EmptyState message="لا توجد دفعات خلال الفترة" /> : (
                    <table className="w-full text-xs min-w-[640px]">
                      <thead>
                        <tr className="bg-[#FA0F20] text-white">
                          <th className="text-right px-4 py-2.5 font-bold">الفاتورة</th>
                          <th className="text-right px-4 py-2.5 font-bold">العميل</th>
                          <th className="text-right px-4 py-2.5 font-bold">التاريخ</th>
                          <th className="text-right px-4 py-2.5 font-bold">طريقة الدفع</th>
                          <th className="px-4 py-2.5 font-bold">المبلغ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ledger.payments.map((row) => (
                          <tr key={row.id} className="border-b border-[#F1F2F3] hover:bg-[#FAFAF9]">
                            <td className="px-4 py-2.5 font-black" dir="ltr">{row.invoiceNumber}</td>
                            <td className="px-4 py-2.5 font-bold text-[#62666D]">{row.customerName}</td>
                            <td className="px-4 py-2.5 text-[#9CA3AF] font-bold">{row.paidAt.slice(0, 10)}</td>
                            <td className="px-4 py-2.5 font-bold">{paymentMethodLabel(row.paymentMethod)}</td>
                            <td className="px-4 py-2.5 font-black text-left text-[#059669]">{fmt(row.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )
                )}

                {movementKind === 'expenses' && (
                  ledger.expenses.length === 0 ? <EmptyState message="لا توجد مصروفات خلال الفترة" /> : (
                    <table className="w-full text-xs min-w-[640px]">
                      <thead>
                        <tr className="bg-[#FA0F20] text-white">
                          <th className="text-right px-4 py-2.5 font-bold">المصروف</th>
                          <th className="text-right px-4 py-2.5 font-bold">التاريخ</th>
                          <th className="text-right px-4 py-2.5 font-bold">التصنيف</th>
                          <th className="text-right px-4 py-2.5 font-bold hidden md:table-cell">ملاحظات</th>
                          <th className="px-4 py-2.5 font-bold">المبلغ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ledger.expenses.map((row) => (
                          <tr key={row.id} className="border-b border-[#F1F2F3] hover:bg-[#FAFAF9]">
                            <td className="px-4 py-2.5 font-black">{row.title}</td>
                            <td className="px-4 py-2.5 text-[#9CA3AF] font-bold">{row.expenseDate}</td>
                            <td className="px-4 py-2.5 font-bold text-[#62666D]">{expenseCategoryLabel(row.category)}</td>
                            <td className="px-4 py-2.5 text-[#9CA3AF] hidden md:table-cell max-w-[220px] truncate">{row.notes || '—'}</td>
                            <td className="px-4 py-2.5 font-black text-left text-[#C4121A]">{fmt(row.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )
                )}

                {movementKind === 'commissions' && (
                  ledger.commissions.length === 0 ? <EmptyState message="لا توجد عمولات معتمدة خلال الفترة" /> : (
                    <table className="w-full text-xs min-w-[640px]">
                      <thead>
                        <tr className="bg-[#FA0F20] text-white">
                          <th className="text-right px-4 py-2.5 font-bold">الوكيل</th>
                          <th className="text-right px-4 py-2.5 font-bold">الحالة</th>
                          <th className="text-right px-4 py-2.5 font-bold">تاريخ الاعتماد</th>
                          <th className="text-right px-4 py-2.5 font-bold">تاريخ الدفع</th>
                          <th className="px-4 py-2.5 font-bold">المبلغ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ledger.commissions.map((row) => (
                          <tr key={row.id} className="border-b border-[#F1F2F3] hover:bg-[#FAFAF9]">
                            <td className="px-4 py-2.5 font-black">{row.dealerName}</td>
                            <td className="px-4 py-2.5 font-bold text-[#62666D]">{commissionStatusLabel(row.status)}</td>
                            <td className="px-4 py-2.5 text-[#9CA3AF] font-bold">{row.approvedAt ? row.approvedAt.slice(0, 10) : '—'}</td>
                            <td className="px-4 py-2.5 text-[#9CA3AF] font-bold">{row.paidAt ? row.paidAt.slice(0, 10) : '—'}</td>
                            <td className="px-4 py-2.5 font-black text-left text-[#C4121A]">{fmt(row.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'periods' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <Card title="حالة الفترة">
              <InfoRow label="الفترة" amount={periodLabel} />
              <InfoRow label="النوع" amount={periodType === 'month' ? 'شهري' : periodType === 'quarter' ? 'كل 3 أشهر' : 'سنوي'} />
              <InfoRow label="الفرع" amount={overview?.branchName || 'كل الفروع'} />
              <InfoRow label="الحالة" amount={PERIOD_STATUS_LABELS[periodStatus] || periodStatus} />
              <InfoRow label="عدد التعديلات" amount={String(state?.period?.revision ?? 0)} />
              <InfoRow
                label="النسخة الحالية"
                amount={currentSnapshot ? `إصدار ${currentSnapshot.version}` : 'لا توجد'}
                strong
              />
              {currentSnapshot && (
                <>
                  <InfoRow label="نوع النسخة" amount={SNAPSHOT_TYPE_LABELS[currentSnapshot.snapshotType] || currentSnapshot.snapshotType} />
                  <InfoRow label="رقم التقرير" amount={currentSnapshot.reportNumber || '—'} muted />
                  <InfoRow label="تاريخ الإصدار" amount={new Date(currentSnapshot.generatedAt).toLocaleDateString('ar-SA-u-ca-gregory')} muted />
                  <InfoRow label="أعدّه" amount={currentSnapshot.generatedByName} muted />
                </>
              )}
            </Card>

            <Card title="جاهزية الإقفال">
              {readiness ? (
                <>
                  <ul className="space-y-2 mb-4">
                    {readiness.checks.map((check) => (
                      <li
                        key={check.code}
                        className={`flex items-start gap-2 p-2.5 rounded-lg border text-xs ${
                          check.status === 'error'
                            ? 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C]'
                            : check.status === 'warning'
                              ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                              : check.status === 'info'
                                ? 'bg-[#F9FAFB] border-[#E7E8EA] text-[#62666D]'
                                : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]'
                        }`}
                      >
                        {check.status === 'pass' ? <FaCheckCircle className="mt-0.5 shrink-0" />
                          : check.status === 'error' || check.status === 'warning' ? <FaExclamationTriangle className="mt-0.5 shrink-0" />
                            : <FaInfoCircle className="mt-0.5 shrink-0" />}
                        <span>
                          <span className="font-black">{check.label}: </span>
                          {check.message}
                          {check.detail ? ` (${check.detail})` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {canClose && (
                    <div className="space-y-2">
                      <button
                        onClick={() => { setAction('soft'); setActionText('') }}
                        disabled={closeDisabled || !readiness.canSoftClose || periodStatus === 'closed'}
                        className="w-full h-11 rounded-xl bg-white border border-[#DC2626] text-[#C4121A] text-sm font-black hover:bg-[#FEF2F2] transition disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
                      >
                        <FaLock className="text-xs" />
                        إقفال مبدئي للفترة
                      </button>
                      <button
                        onClick={() => { setAction('final'); setActionText('') }}
                        disabled={closeDisabled || !readiness.canFinalClose}
                        className="w-full h-11 rounded-xl bg-gradient-to-l from-[#DC2626] to-[#9B1B30] text-white text-sm font-black hover:shadow-lg hover:shadow-red-500/25 transition disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2"
                      >
                        <FaLock className="text-xs" />
                        إقفال نهائي للفترة
                      </button>
                      {canReopen && (periodStatus === 'soft_closed' || periodStatus === 'closed') && (
                        <button
                          onClick={() => { setAction('reopen'); setActionText('') }}
                          disabled={acting}
                          className="w-full h-11 rounded-xl bg-white border border-[#E7E8EA] text-[#62666D] text-sm font-black hover:text-[#111214] hover:border-[#DC2626]/40 transition inline-flex items-center justify-center gap-2"
                        >
                          <FaUnlockAlt className="text-xs" />
                          إعادة فتح الفترة
                        </button>
                      )}
                    </div>
                  )}
                  {!canClose && (
                    <p className="text-[11px] font-bold text-[#9CA3AF]">لديك صلاحية العرض فقط، الإقفال يحتاج صلاحية محاسبة</p>
                  )}
                </>
              ) : <EmptyState message="لا توجد بيانات جاهزية" />}
            </Card>

            <Card title="سجل النسخ المالية">
              {loadingSnapshots ? (
                <EmptyState message="جارٍ تحميل النسخ" />
              ) : snapshots.length === 0 ? (
                <EmptyState message="لم تُنشأ أي نسخة مالية لهذه الفترة" />
              ) : (
                <ul className="space-y-2">
                  {snapshots.map((snapshot) => (
                    <li key={snapshot.id} className="border border-[#E7E8EA] rounded-lg px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-[#111214]">
                          إصدار {snapshot.version} · {SNAPSHOT_TYPE_LABELS[snapshot.snapshotType] || snapshot.snapshotType}
                        </span>
                        <span className="text-[10px] font-bold text-[#9CA3AF]">
                          {new Date(snapshot.generatedAt).toLocaleDateString('ar-SA-u-ca-gregory')}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#62666D] font-bold mt-1">
                        {snapshot.reportNumber ? <span dir="ltr">{snapshot.reportNumber}</span> : 'بدون رقم تقرير'}
                        {' · '}{snapshot.generatedByName}
                      </div>
                      {snapshot.closingNotes && (
                        <div className="text-[11px] text-[#9CA3AF] mt-1 line-clamp-2">{snapshot.closingNotes}</div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className="bg-white border border-[#E7E8EA] rounded-2xl shadow-sm overflow-hidden">
            <div className="px-4 sm:px-5 py-3 border-b border-[#E7E8EA] bg-[#FCFCFB]">
              <h2 className="text-sm font-black text-[#111214]">كل الفترات المحاسبية</h2>
            </div>
            <PeriodList branchId={branchId} />
          </div>
        </div>
      )}

      {tab === 'report' && (
        <div className="space-y-4">
          {!canReport && (
            <div className="p-3 rounded-xl border bg-[#FFFBEB] border-[#FDE68A] text-xs font-bold text-[#B45309]">
              ليس لديك صلاحية لإصدار التقارير
            </div>
          )}

          {canReport && (
            <>
              <div className="bg-white border border-[#E7E8EA] rounded-2xl shadow-sm px-4 sm:px-5 py-4">
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-bold text-[#62666D] mb-1.5">مصدر التقرير</label>
                    <SelectList
                      value={reportSource}
                      onChange={setReportSource}
                      options={[
                        { value: 'live', label: 'بيانات حية الآن' },
                        ...snapshots.map((snapshot) => ({
                          value: snapshot.id,
                          label: `إصدار ${snapshot.version} · ${SNAPSHOT_TYPE_LABELS[snapshot.snapshotType] || snapshot.snapshotType}`,
                        })),
                      ]}
                      ariaLabel="مصدر التقرير"
                      disabled={loadingSnapshots}
                    />
                  </div>
                  <a
                    href={reportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-11 px-5 rounded-xl bg-gradient-to-l from-[#DC2626] to-[#9B1B30] text-white text-sm font-black hover:shadow-lg hover:shadow-red-500/25 transition-all inline-flex items-center justify-center gap-2"
                  >
                    <FaPrint className="text-xs" />
                    فتح التقرير للطباعة
                  </a>
                </div>
              </div>

              <div className="bg-white border border-[#E7E8EA] rounded-2xl shadow-sm overflow-hidden">
                <div className="px-4 sm:px-5 py-3 border-b border-[#E7E8EA] bg-[#FCFCFB] flex items-center justify-between gap-3">
                  <h2 className="text-sm font-black text-[#111214]">معاينة التقرير</h2>
                  <span className="text-[11px] font-bold text-[#9CA3AF]">{periodLabel}</span>
                </div>

                {loadingReport || !report ? (
                  <EmptyState message={loadingReport ? 'جارٍ تجهيز التقرير' : 'تعذر تجهيز التقرير'} />
                ) : (
                  <div className="px-4 sm:px-5 py-4 space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="bg-[#F9FAFB] border border-[#E7E8EA] rounded-xl px-3 py-2.5">
                        <div className="text-[10px] font-bold text-[#9CA3AF]">رقم التقرير</div>
                        <div className="text-xs font-black mt-1" dir="ltr">{report.reportNumber}</div>
                      </div>
                      <div className="bg-[#F9FAFB] border border-[#E7E8EA] rounded-xl px-3 py-2.5">
                        <div className="text-[10px] font-bold text-[#9CA3AF]">الحالة</div>
                        <div className="text-xs font-black mt-1">{report.statusLabel}</div>
                      </div>
                      <div className="bg-[#F9FAFB] border border-[#E7E8EA] rounded-xl px-3 py-2.5">
                        <div className="text-[10px] font-bold text-[#9CA3AF]">الفرع</div>
                        <div className="text-xs font-black mt-1">{report.branchName}</div>
                      </div>
                      <div className="bg-[#F9FAFB] border border-[#E7E8EA] rounded-xl px-3 py-2.5">
                        <div className="text-[10px] font-bold text-[#9CA3AF]">أعدّه</div>
                        <div className="text-xs font-black mt-1">{report.generatedByName}</div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="border border-[#E7E8EA] rounded-xl px-3 py-2.5">
                        <div className="text-[10px] font-bold text-[#9CA3AF]">صافي المبيعات</div>
                        <div className="text-sm font-black mt-1">{money(report.summary.sales.netSales)}</div>
                      </div>
                      <div className="border border-[#E7E8EA] rounded-xl px-3 py-2.5">
                        <div className="text-[10px] font-bold text-[#9CA3AF]">صافي الربح</div>
                        <div className="text-sm font-black mt-1 text-[#059669]">{money(report.summary.profit.netProfit)}</div>
                      </div>
                      <div className="border border-[#E7E8EA] rounded-xl px-3 py-2.5">
                        <div className="text-[10px] font-bold text-[#9CA3AF]">صافي التدفق النقدي</div>
                        <div className="text-sm font-black mt-1">{money(report.summary.profit.netCashFlow)}</div>
                      </div>
                    </div>

                    <div className="text-[11px] text-[#9CA3AF] font-bold">
                      عدد بنود التقرير: {report.lines.length}
                      {report.closingNotes ? ` · ${report.closingNotes}` : ''}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Close / reopen modal */}
      {action && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm"
          onClick={() => { if (!acting) { setAction(null); setActionText('') } }}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-md shadow-2xl overflow-hidden"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#E7E8EA] bg-[#FCFCFB]">
              <h3 className="text-sm font-black text-[#111214]">
                {action === 'reopen' ? 'إعادة فتح الفترة' : action === 'soft' ? 'الإقفال المبدئي للفترة' : 'الإقفال النهائي للفترة'}
              </h3>
              <button
                onClick={() => { setAction(null); setActionText('') }}
                disabled={acting}
                className="text-[#62666D] hover:text-[#111214] transition text-sm"
                aria-label="إغلاق"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="bg-[#F9FAFB] border border-[#E7E8EA] rounded-xl px-3 py-2.5 text-xs">
                <div className="flex justify-between py-1">
                  <span className="text-[#62666D] font-bold">الفترة</span>
                  <span className="font-black">{periodLabel}</span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-[#62666D] font-bold">الفرع</span>
                  <span className="font-black">{overview?.branchName || 'كل الفروع'}</span>
                </div>
                {summary && (
                  <div className="flex justify-between py-1">
                    <span className="text-[#62666D] font-bold">صافي الربح</span>
                    <span className="font-black">{money(summary.profit.netProfit)}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#62666D] mb-1.5">
                  {action === 'reopen' ? 'سبب إعادة الفتح (إلزامي)' : 'ملاحظات الإقفال (اختياري)'}
                </label>
                <textarea
                  value={actionText}
                  onChange={(event) => setActionText(event.target.value)}
                  rows={3}
                  maxLength={action === 'reopen' ? 500 : 1000}
                  placeholder={action === 'reopen' ? 'اكتب سبب إعادة فتح الفترة' : 'ملاحظات تُحفظ مع النسخة المالية'}
                  className="w-full rounded-xl border border-[#E7E8EA] px-3 py-2.5 text-sm font-bold text-[#111214] focus:outline-none focus:border-[#DC2626] resize-none"
                />
              </div>

              {action === 'final' && (
                <p className="text-[11px] font-bold text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
                  الإقفال النهائي يجمّد أرقام الفترة ويصدر لها رقم تقرير دائم، ولا يُلغى إلا بإعادة فتح موثّقة.
                </p>
              )}

              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => { setAction(null); setActionText('') }}
                  disabled={acting}
                  className="h-10 px-4 rounded-xl border border-[#E7E8EA] text-xs font-bold text-[#62666D] hover:text-[#111214] transition"
                >
                  إلغاء
                </button>
                <button
                  onClick={runPeriodAction}
                  disabled={acting || (action === 'reopen' && actionText.trim().length < 3)}
                  className="h-10 px-5 rounded-xl bg-gradient-to-l from-[#DC2626] to-[#9B1B30] text-white text-xs font-black hover:shadow-lg hover:shadow-red-500/25 transition disabled:opacity-50 inline-flex items-center gap-2"
                >
                  {acting && <FaSync className="animate-spin text-[10px]" />}
                  {action === 'reopen' ? 'تأكيد إعادة الفتح' : 'تأكيد الإقفال'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function PeriodList({ branchId }: { branchId: string }) {
  const [rows, setRows] = useState<Array<{
    id: string
    label: string
    branchName: string
    status: string
    revision: number
    startDate: string
  }>>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    try {
      setLoading(true)
      const { getAccountingPeriods } = await import('@/app/actions/accounting')
      const result = await getAccountingPeriods({ branchId: branchId || null, limit: 30 })
      if (result.success) {
        setRows(result.data.map((period) => ({
          id: period.id,
          label: period.label,
          branchName: period.branchName,
          status: period.status,
          revision: period.revision,
          startDate: period.startDate,
        })))
      }
    } catch {
      /* the empty state below covers the failure */
    } finally {
      setLoading(false)
    }
  }, [branchId])

  const skipInitialLoad = useRef(false)

  useEffect(() => {
    if (skipInitialLoad.current) {
      skipInitialLoad.current = false
      return
    }
    load()
  }, [load])

  if (loading) return <EmptyState message="جارٍ تحميل الفترات" />
  if (rows.length === 0) return <EmptyState message="لا توجد فترات محاسبية مسجّلة بعد" />

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs min-w-[560px]">
        <thead>
          <tr className="bg-[#FA0F20] text-white">
            <th className="text-right px-4 py-2.5 font-bold">الفترة</th>
            <th className="text-right px-4 py-2.5 font-bold">الفرع</th>
            <th className="text-right px-4 py-2.5 font-bold">الحالة</th>
            <th className="text-right px-4 py-2.5 font-bold">البداية</th>
            <th className="px-4 py-2.5 font-bold">التعديلات</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b border-[#F1F2F3] hover:bg-[#FAFAF9]">
              <td className="px-4 py-2.5 font-black">{row.label}</td>
              <td className="px-4 py-2.5 font-bold text-[#62666D]">{row.branchName}</td>
              <td className="px-4 py-2.5 font-bold">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black ${
                  row.status === 'closed'
                    ? 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]'
                    : row.status === 'soft_closed'
                      ? 'bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]'
                      : row.status === 'reopened'
                        ? 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]'
                        : 'bg-[#F9FAFB] text-[#62666D] border border-[#E7E8EA]'
                }`}>
                  {PERIOD_STATUS_LABELS[row.status] || row.status}
                </span>
              </td>
              <td className="px-4 py-2.5 text-[#9CA3AF] font-bold">{row.startDate}</td>
              <td className="px-4 py-2.5 text-center font-black">{row.revision}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
