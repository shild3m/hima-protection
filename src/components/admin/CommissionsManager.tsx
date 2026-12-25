'use client'

import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '@/components/AuthProvider'
import SelectList from '@/components/ui/SelectList'
import {
  FaSearch,
  FaEye,
  FaTimes,
  FaSpinner,
  FaBoxOpen,
  FaCheckCircle,
  FaExclamationTriangle,
  FaExchangeAlt,
  FaUser,
  FaBuilding,
  FaCalendarAlt,
  FaMoneyBillWave,
  FaHandshake,
  FaBan,
  FaSlidersH,
  FaChartBar,
} from 'react-icons/fa'
import CommissionRulesManager from '@/components/admin/CommissionRulesManager'

type CommissionStatus = 'pending' | 'approved' | 'paid' | 'cancelled'

interface CommissionRow {
  id: string
  referral_id: string
  dealer_id: string
  service_id: string | null
  calculation_type: 'fixed' | 'percentage'
  rate_value: number
  calculated_amount: number
  status: CommissionStatus
  approved_at: string | null
  paid_at: string | null
  payment_notes: string | null
  notes: string | null
  created_at: string
  referral?: { referral_code?: string; customer_name?: string; customer_phone?: string }
  dealer?: { business_name?: string; phone?: string }
  service?: { name?: string; base_price?: number }
}

interface DealerOption {
  id: string
  business_name: string
}

interface MonthlyReportRow {
  dealer_id: string
  dealer_name: string
  total_referrals: number
  completed_referrals: number
  pending_amount: number
  approved_amount: number
  paid_amount: number
  total_amount: number
}

const STATUS_LABELS: Record<CommissionStatus, string> = {
  pending: 'قيد الانتظار',
  approved: 'معتمدة',
  paid: 'مدفوعة',
  cancelled: 'ملغاة',
}

// إخفاء البادئة الإنجليزية التلقائية التي تضيفها دالة إنشاء العمولة
function cleanCommissionNotes(notes: string | null): string {
  if (!notes) return ''
  return notes
    .replace(/^Created via rule:\s*/i, '')
    .replace(/^Created via dealer default config\s*/i, '')
    .trim()
}

const STATUS_BADGE: Record<CommissionStatus, string> = {
  pending: 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]',
  approved: 'bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE]',
  paid: 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]',
  cancelled: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
}

function statusBadge(status: CommissionStatus) {
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold border ${STATUS_BADGE[status] || 'bg-[#F7F7F5] text-[#62666D] border-[#E7E8EA]'}`}>
      {STATUS_LABELS[status] || status}
    </span>
  )
}

function money(value: number) {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value || 0)
}

function monthRange(month: string): { created_from?: string; created_to?: string } {
  if (!month) return {}
  const start = new Date(`${month}-01T00:00:00.000Z`)
  const end = new Date(start)
  end.setUTCMonth(end.getUTCMonth() + 1)
  return { created_from: start.toISOString(), created_to: end.toISOString() }
}

export default function CommissionsManager() {
  const { hasPermission } = useAuth()
  const canRead = hasPermission('commissions', 'read')
  const canApprove = hasPermission('commissions', 'approve')
  const canPay = hasPermission('commissions', 'pay')
  const canUpdate = hasPermission('commissions', 'update')

  const [view, setView] = useState<'list' | 'rules' | 'report'>('list')
  const [rows, setRows] = useState<CommissionRow[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [dealerFilter, setDealerFilter] = useState<string>('all')
  const [month, setMonth] = useState('')
  const [dealers, setDealers] = useState<DealerOption[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [counts, setCounts] = useState<Record<string, number>>({})

  const [selected, setSelected] = useState<CommissionRow | null>(null)
  const [confirmAction, setConfirmAction] = useState<'approve' | 'pay' | 'cancel' | null>(null)
  const [actionNote, setActionNote] = useState('')
  const [actionError, setActionError] = useState('')
  const [saving, setSaving] = useState(false)
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  const [report, setReport] = useState<MonthlyReportRow[]>([])
  const [reportMonth, setReportMonth] = useState(new Date().toISOString().slice(0, 7))
  const [reportLoading, setReportLoading] = useState(false)

  useEffect(() => {
    if (!notification) return
    const t = setTimeout(() => setNotification(null), 4000)
    return () => clearTimeout(t)
  }, [notification])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => { setPage(1) }, [debouncedSearch, statusFilter, dealerFilter, month])

  const loadDealers = useCallback(async () => {
    try {
      const { getDealers } = await import('@/app/actions/dealer')
      const res = await getDealers({ is_active: true }, { field: 'business_name', direction: 'asc' }, 1, 200)
      if ('data' in res) setDealers((res.data || []).map((d: DealerOption) => ({ id: d.id, business_name: d.business_name })))
    } catch { /* ignore */ }
  }, [])

  useEffect(() => { if (canRead) loadDealers() }, [canRead, loadDealers])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { getCommissions } = await import('@/app/actions/commission')
      const res = await getCommissions(
        {
          search: debouncedSearch || undefined,
          status: statusFilter !== 'all' ? (statusFilter as CommissionStatus) : undefined,
          dealer_id: dealerFilter !== 'all' ? dealerFilter : undefined,
          ...monthRange(month),
        },
        { field: 'created_at', direction: 'desc' },
        page,
        20,
      )
      if ('data' in res) {
        setRows((res.data || []) as CommissionRow[])
        setTotal(res.total || 0)
        setTotalPages(res.total_pages || 1)
      }
    } finally {
      setLoading(false)
    }
  }, [debouncedSearch, statusFilter, dealerFilter, month, page])

  const loadCounts = useCallback(async () => {
    try {
      const { getCommissions } = await import('@/app/actions/commission')
      const statuses: (CommissionStatus | 'all')[] = ['all', 'pending', 'approved', 'paid', 'cancelled']
      const results = await Promise.all(
        statuses.map(s => getCommissions(s === 'all' ? {} : { status: s }, { field: 'created_at', direction: 'desc' }, 1, 1))
      )
      const next: Record<string, number> = {}
      statuses.forEach((s, i) => { next[s] = (results[i] as { total?: number }).total || 0 })
      setCounts(next)
    } catch { /* ignore */ }
  }, [])

  const loadReport = useCallback(async () => {
    setReportLoading(true)
    try {
      const { getCommissionMonthlyReport } = await import('@/app/actions/commission')
      const res = await getCommissionMonthlyReport(reportMonth)
      setReport(res || [])
    } catch {
      setReport([])
    } finally {
      setReportLoading(false)
    }
  }, [reportMonth])

  useEffect(() => { if (canRead) load() }, [canRead, load])
  useEffect(() => { if (canRead) loadCounts() }, [canRead, loadCounts])
  useEffect(() => { if (canRead && view === 'report') loadReport() }, [canRead, view, loadReport])

  const refreshAll = async () => {
    await Promise.all([load(), loadCounts(), view === 'report' ? loadReport() : Promise.resolve()])
  }

  const openDetails = (r: CommissionRow) => {
    setSelected(r)
    setConfirmAction(null)
    setActionNote('')
    setActionError('')
  }

  const closeModal = () => {
    setSelected(null)
    setConfirmAction(null)
    setActionNote('')
    setActionError('')
  }

  const handleAction = async () => {
    if (!selected || !confirmAction) return
    setSaving(true)
    setActionError('')
    try {
      const { approveCommission, payCommission, cancelCommission } = await import('@/app/actions/commission')
      let res: { success: boolean; error?: string }
      if (confirmAction === 'approve') {
        res = await approveCommission(selected.id)
      } else if (confirmAction === 'pay') {
        res = await payCommission(selected.id, actionNote || undefined)
      } else {
        res = await cancelCommission(selected.id, actionNote || undefined)
      }
      if (res.success) {
        setNotification({
          type: 'success',
          message: confirmAction === 'approve' ? 'تم اعتماد العمولة' : confirmAction === 'pay' ? 'تم تسجيل صرف العمولة' : 'تم إلغاء العمولة',
        })
        closeModal()
        await refreshAll()
      } else {
        setActionError(res.error || 'تعذّر تنفيذ الإجراء')
      }
    } catch {
      setActionError('حدث خطأ غير متوقع')
    } finally {
      setSaving(false)
    }
  }

  if (!canRead) return null

  const dealerOptions = [{ value: 'all', label: 'كل الوكلاء' }, ...dealers.map(d => ({ value: d.id, label: d.business_name }))]
  const statusOptions = [
    { value: 'all', label: 'كل الحالات' },
    { value: 'pending', label: 'قيد الانتظار' },
    { value: 'approved', label: 'معتمدة' },
    { value: 'paid', label: 'مدفوعة' },
    { value: 'cancelled', label: 'ملغاة' },
  ]

  const summary = [
    { key: 'all', label: 'الإجمالي', color: 'text-[#111214]' },
    { key: 'pending', label: 'قيد الانتظار', color: 'text-[#D97706]' },
    { key: 'approved', label: 'معتمدة', color: 'text-[#2563EB]' },
    { key: 'paid', label: 'مدفوعة', color: 'text-[#059669]' },
    { key: 'cancelled', label: 'ملغاة', color: 'text-[#DC2626]' },
  ]

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="bg-white border border-[#E7E8EA] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#DC2626] text-white flex items-center justify-center text-lg shrink-0 shadow-sm shadow-[#DC2626]/20">
            <FaExchangeAlt />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black text-[#111214]">القواعد والعمولات</h1>
            <p className="text-[#62666D] text-xs mt-0.5">إدارة القواعد، متابعة العمولات، واعتمادها وصرفها من مكان واحد</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 bg-[#F7F7F5] border border-[#E7E8EA] rounded-xl p-1">
          {[
            { key: 'list', label: 'العمولات', icon: <FaMoneyBillWave className="text-[11px]" /> },
            { key: 'rules', label: 'قواعد العمولات', icon: <FaSlidersH className="text-[11px]" /> },
            { key: 'report', label: 'التقرير الشهري', icon: <FaChartBar className="text-[11px]" /> },
          ].map(tab => (
            <button
              key={tab.key}
              onClick={() => setView(tab.key as 'list' | 'rules' | 'report')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1.5 ${view === tab.key ? 'bg-[#DC2626] text-white shadow-sm' : 'text-[#62666D] hover:bg-white hover:text-[#111214]'}`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {notification && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-bold border ${notification.type === 'success' ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]' : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'}`}>
          {notification.type === 'success' ? <FaCheckCircle /> : <FaExclamationTriangle />}
          {notification.message}
        </div>
      )}

      {view === 'list' ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {summary.map(s => (
              <button
                key={s.key}
                onClick={() => { setStatusFilter(s.key); setPage(1) }}
                className={`bg-white border rounded-2xl p-4 text-right transition-all ${statusFilter === s.key ? 'border-[#DC2626] shadow-sm' : 'border-[#E7E8EA] hover:border-[#D4D6DA]'}`}
              >
                <p className="text-[11px] font-bold text-[#62666D]">{s.label}</p>
                <p className={`text-2xl font-black mt-1 ${s.color}`}>{counts[s.key] ?? '—'}</p>
              </button>
            ))}
          </div>

          <div className="bg-white border border-[#E7E8EA] rounded-2xl p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-2 lg:col-span-5">
                <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">البحث</label>
                <div className="relative">
                  <FaSearch className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9A9DA3] text-xs pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="بحث باسم الوكيل أو العميل..."
                    className="w-full h-11 bg-white border border-[#E7E8EA] rounded-xl shadow-sm pr-9 pl-3 text-sm text-[#111214] placeholder-[#9A9DA3] focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-[#DC2626]/10 transition-all"
                    autoComplete="off"
                    aria-label="بحث باسم الوكيل أو العميل"
                  />
                </div>
              </div>
              <div className="lg:col-span-2">
                <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">الحالة</label>
                <SelectList value={statusFilter} onChange={v => setStatusFilter(String(v || 'all'))} options={statusOptions} placeholder="كل الحالات" />
              </div>
              <div className="lg:col-span-3">
                <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">الوكيل</label>
                <SelectList value={dealerFilter} onChange={v => setDealerFilter(String(v || 'all'))} options={dealerOptions} placeholder="كل الوكلاء" />
              </div>
              <div className="lg:col-span-2">
                <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">الشهر</label>
                <div className="relative">
                  <FaCalendarAlt className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9A9DA3] text-xs pointer-events-none" />
                  <input
                    type="month"
                    value={month}
                    onChange={e => setMonth(e.target.value)}
                    className="w-full h-11 bg-white border border-[#E7E8EA] rounded-xl shadow-sm pr-9 pl-3 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-[#DC2626]/10 transition-all"
                    aria-label="شهر الإنشاء"
                  />
                </div>
              </div>
              {(search || statusFilter !== 'all' || dealerFilter !== 'all' || month) ? (
                <div className="sm:col-span-2 lg:col-span-12 flex justify-end">
                  <button
                    onClick={() => { setSearch(''); setStatusFilter('all'); setDealerFilter('all'); setMonth(''); setPage(1) }}
                    className="text-xs font-bold text-[#DC2626] hover:text-[#9B1B30] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg hover:bg-[#FEF2F2] transition-all"
                  >
                    <FaTimes /> مسح الفلاتر
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-20">
              <FaSpinner className="animate-spin text-[#DC2626] text-2xl" />
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-[#9A9DA3]">
              <FaBoxOpen className="text-4xl mb-3" />
              <p className="text-sm font-medium">لا توجد عمولات</p>
            </div>
          ) : (
            <div className="bg-white border border-[#E7E8EA] rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#DC2626] bg-[#DC2626]">
                      <th className="text-center px-4 py-3 text-xs font-bold text-[#111214]">الوكيل</th>
                      <th className="text-center px-4 py-3 text-xs font-bold text-[#111214]">الإحالة</th>
                      <th className="text-center px-4 py-3 text-xs font-bold text-[#111214]">الخدمة</th>
                      <th className="text-center px-4 py-3 text-xs font-bold text-[#111214]">النوع</th>
                      <th className="text-center px-4 py-3 text-xs font-bold text-[#111214]">المبلغ</th>
                      <th className="text-center px-4 py-3 text-xs font-bold text-[#111214]">الحالة</th>
                      <th className="text-center px-4 py-3 text-xs font-bold text-[#111214]">التاريخ</th>
                      <th className="text-center px-4 py-3 text-xs font-bold text-[#111214]">إجراء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(c => (
                      <tr key={c.id} className="border-b border-[#E7E8EA] hover:bg-[#F7F7F5]/50 transition-colors">
                        <td className="px-4 py-3 text-center font-bold text-[#111214]">{c.dealer?.business_name || '—'}</td>
                        <td className="px-4 py-3 text-center text-[#62666D] whitespace-nowrap" dir="ltr">{c.referral?.referral_code || '—'}</td>
                        <td className="px-4 py-3 text-center text-[#62666D]">{c.service?.name || '—'}</td>
                        <td className="px-4 py-3 text-center text-[#62666D] text-xs whitespace-nowrap">
                          {c.calculation_type === 'percentage' ? `${c.rate_value}%` : 'مبلغ ثابت'}
                        </td>
                        <td className="px-4 py-3 text-center font-black text-[#111214] whitespace-nowrap" dir="ltr">{money(c.calculated_amount)}</td>
                        <td className="px-4 py-3 text-center">{statusBadge(c.status)}</td>
                        <td className="px-4 py-3 text-center text-[#62666D] text-xs whitespace-nowrap">{new Date(c.created_at).toLocaleDateString('en-GB')}</td>
                        <td className="px-4 py-3 text-center">
                          <button onClick={() => openDetails(c)} className="px-3 py-1.5 rounded-lg border border-[#E7E8EA] bg-white hover:bg-[#F7F7F5] text-xs font-bold text-[#111214] inline-flex items-center gap-1.5">
                            <FaEye className="text-[#62666D]" /> عرض
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-[#E7E8EA] text-xs text-[#62666D]">
                <span>إجمالي: <span className="font-bold text-[#111214]">{total}</span></span>
                <div className="flex items-center gap-2">
                  <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-3 py-1.5 rounded-lg border border-[#E7E8EA] disabled:opacity-40 hover:bg-[#F7F7F5] font-bold">السابق</button>
                  <span className="font-bold">{page} / {totalPages}</span>
                  <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)} className="px-3 py-1.5 rounded-lg border border-[#E7E8EA] disabled:opacity-40 hover:bg-[#F7F7F5] font-bold">التالي</button>
                </div>
              </div>
            </div>
          )}
        </>
      ) : view === 'rules' ? (
        <CommissionRulesManager embedded />
      ) : (
        <>
          <div className="bg-white border border-[#E7E8EA] rounded-2xl p-4 flex flex-wrap items-end gap-3">
            <div className="w-48">
              <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">شهر التقرير</label>
              <div className="relative">
                <FaCalendarAlt className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9A9DA3] text-xs pointer-events-none" />
                <input
                  type="month"
                  value={reportMonth}
                  onChange={e => setReportMonth(e.target.value)}
                  className="w-full h-11 bg-white border border-[#E7E8EA] rounded-xl shadow-sm pr-9 pl-3 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-[#DC2626]/10 transition-all"
                  aria-label="شهر التقرير"
                />
              </div>
            </div>
          </div>
          {reportLoading ? (
            <div className="flex items-center justify-center py-20">
              <FaSpinner className="animate-spin text-[#DC2626] text-2xl" />
            </div>
          ) : report.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-[#9A9DA3]">
              <FaBoxOpen className="text-4xl mb-3" />
              <p className="text-sm font-medium">لا توجد بيانات لهذا الشهر</p>
            </div>
          ) : (
            <div className="bg-white border border-[#E7E8EA] rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#991B1B] bg-[#991B1B]">
                      <th className="text-center px-4 py-3 text-xs font-bold text-white">الوكيل</th>
                      <th className="text-center px-4 py-3 text-xs font-bold text-white">الإحالات</th>
                      <th className="text-center px-4 py-3 text-xs font-bold text-white">مكتملة</th>
                      <th className="text-center px-4 py-3 text-xs font-bold text-white">قيد الانتظار</th>
                      <th className="text-center px-4 py-3 text-xs font-bold text-white">معتمدة</th>
                      <th className="text-center px-4 py-3 text-xs font-bold text-white">مدفوعة</th>
                      <th className="text-center px-4 py-3 text-xs font-bold text-white">الإجمالي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.map(r => (
                      <tr key={r.dealer_id} className="border-b border-[#E7E8EA] hover:bg-[#F7F7F5]/50">
                        <td className="px-4 py-3 text-center font-bold text-[#111214]">{r.dealer_name}</td>
                        <td className="px-4 py-3 text-center text-[#62666D]">{r.total_referrals}</td>
                        <td className="px-4 py-3 text-center text-[#62666D]">{r.completed_referrals}</td>
                        <td className="px-4 py-3 text-center text-[#D97706] font-bold" dir="ltr">{money(r.pending_amount)}</td>
                        <td className="px-4 py-3 text-center text-[#2563EB] font-bold" dir="ltr">{money(r.approved_amount)}</td>
                        <td className="px-4 py-3 text-center text-[#059669] font-bold" dir="ltr">{money(r.paid_amount)}</td>
                        <td className="px-4 py-3 text-center font-black text-[#111214]" dir="ltr">{money(r.total_amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={closeModal}>
          <div className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-xl max-h-[85vh] overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-[#E7E8EA] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#DC2626]/10 flex items-center justify-center">
                  <FaMoneyBillWave className="text-[#DC2626]" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#111214]">تفاصيل العمولة</h3>
                  <p className="text-[11px] text-[#9A9DA3] font-medium mt-0.5">{statusBadge(selected.status)}</p>
                </div>
              </div>
              <button onClick={closeModal} className="text-[#9A9DA3] hover:text-[#111214] p-1.5 rounded-lg hover:bg-[#F1F2F3]" aria-label="إغلاق">
                <FaTimes />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto max-h-[calc(85vh-88px)]">
              <div className="rounded-xl bg-[#FBFBFA] border border-[#E7E8EA] p-4 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold text-[#9A9DA3]">المبلغ المحسوب</p>
                  <p className="text-2xl font-black text-[#111214]" dir="ltr">{money(selected.calculated_amount)}</p>
                </div>
                <span className="text-xs font-bold text-[#62666D] bg-white border border-[#E7E8EA] rounded-lg px-3 py-1.5">
                  {selected.calculation_type === 'percentage' ? `${selected.rate_value}%` : 'مبلغ ثابت'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <InfoRow icon={<FaBuilding className="text-[#2563EB] text-[11px]" />} label="الوكيل" value={selected.dealer?.business_name || '—'} />
                <InfoRow icon={<FaHandshake className="text-[#0891B2] text-[11px]" />} label="الإحالة" value={selected.referral?.referral_code || '—'} ltr />
                <InfoRow icon={<FaUser className="text-[#DC2626] text-[11px]" />} label="العميل" value={selected.referral?.customer_name || '—'} />
                <InfoRow icon={<FaExchangeAlt className="text-[#7C3AED] text-[11px]" />} label="الخدمة" value={selected.service?.name || '—'} />
                <InfoRow icon={<FaCalendarAlt className="text-[#D97706] text-[11px]" />} label="تاريخ الإنشاء" value={new Date(selected.created_at).toLocaleDateString('en-GB')} />
                <InfoRow icon={<FaCheckCircle className="text-[#059669] text-[11px]" />} label="تاريخ الاعتماد" value={selected.approved_at ? new Date(selected.approved_at).toLocaleDateString('en-GB') : '—'} />
                <InfoRow icon={<FaMoneyBillWave className="text-[#059669] text-[11px]" />} label="تاريخ الصرف" value={selected.paid_at ? new Date(selected.paid_at).toLocaleDateString('en-GB') : '—'} />
              </div>

              {cleanCommissionNotes(selected.notes) && (
                <div className="bg-[#FBFBFA] border border-[#E7E8EA] rounded-xl p-4">
                  <p className="text-[10px] font-bold text-[#9A9DA3] mb-1">ملاحظات</p>
                  <p className="text-sm text-[#111214] whitespace-pre-wrap">{cleanCommissionNotes(selected.notes)}</p>
                </div>
              )}
              {selected.payment_notes && (
                <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-4">
                  <p className="text-[10px] font-bold text-[#059669] mb-1">ملاحظات الصرف</p>
                  <p className="text-sm text-[#111214] whitespace-pre-wrap">{selected.payment_notes}</p>
                </div>
              )}

              {actionError && (
                <div className="flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-bold bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626]">
                  <FaExclamationTriangle className="shrink-0" />
                  {actionError}
                </div>
              )}

              {!confirmAction && (
                <div className="border-t border-[#E7E8EA] pt-4 flex flex-wrap gap-2">
                  {selected.status === 'pending' && canApprove && (
                    <button onClick={() => { setConfirmAction('approve'); setActionError('') }} className="px-4 py-2 rounded-xl text-sm font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] inline-flex items-center gap-2">
                      <FaCheckCircle /> اعتماد
                    </button>
                  )}
                  {selected.status === 'approved' && canPay && (
                    <button onClick={() => { setConfirmAction('pay'); setActionError('') }} className="px-4 py-2 rounded-xl text-sm font-bold text-white bg-[#059669] hover:bg-[#047857] inline-flex items-center gap-2">
                      <FaMoneyBillWave /> تسجيل الصرف
                    </button>
                  )}
                  {['pending', 'approved'].includes(selected.status) && canUpdate && (
                    <button onClick={() => { setConfirmAction('cancel'); setActionError('') }} className="px-4 py-2 rounded-xl text-sm font-bold text-white bg-[#DC2626] hover:bg-[#9B1B30] inline-flex items-center gap-2">
                      <FaBan /> إلغاء
                    </button>
                  )}
                  {((selected.status === 'pending' && !canApprove && !canUpdate) ||
                    (selected.status === 'approved' && !canPay && !canUpdate) ||
                    ['paid', 'cancelled'].includes(selected.status)) && (
                    <p className="text-[11px] text-[#9A9DA3] font-medium">لا توجد إجراءات متاحة لهذه العمولة.</p>
                  )}
                </div>
              )}

              {confirmAction && (
                <div className="border-t border-[#E7E8EA] pt-4 space-y-3">
                  <p className="text-sm font-bold text-[#111214]">
                    {confirmAction === 'approve'
                      ? 'هل تريد اعتماد هذه العمولة؟'
                      : confirmAction === 'pay'
                        ? 'هل تريد تأكيد صرف هذه العمولة؟ لا يمكن التراجع عن الصرف.'
                        : 'هل تريد إلغاء هذه العمولة؟'}
                  </p>
                  {confirmAction !== 'approve' && (
                    <div>
                      <label className="text-xs font-bold text-[#62666D] mb-1.5 block">
                        {confirmAction === 'pay' ? 'ملاحظات الصرف (اختياري)' : 'سبب الإلغاء (اختياري)'}
                      </label>
                      <textarea
                        value={actionNote}
                        onChange={e => setActionNote(e.target.value)}
                        rows={2}
                        className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#DC2626]"
                        autoComplete="off"
                      />
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={handleAction}
                      disabled={saving}
                      className="px-5 py-2 rounded-xl text-sm font-bold text-white bg-[#DC2626] hover:bg-[#9B1B30] disabled:opacity-50 inline-flex items-center gap-2"
                    >
                      {saving && <FaSpinner className="animate-spin" />}
                      {confirmAction === 'approve' ? 'تأكيد الاعتماد' : confirmAction === 'pay' ? 'تأكيد الصرف' : 'تأكيد الإلغاء'}
                    </button>
                    <button
                      onClick={() => { setConfirmAction(null); setActionNote(''); setActionError('') }}
                      disabled={saving}
                      className="px-5 py-2 rounded-xl text-sm font-bold text-[#62666D] bg-[#F7F7F5] hover:bg-[#ECEEEF] disabled:opacity-50"
                    >
                      رجوع
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function InfoRow({ icon, label, value, ltr }: { icon: React.ReactNode; label: string; value: string; ltr?: boolean }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-[#E7E8EA] bg-[#FBFBFA] px-3.5 py-3">
      <span className="w-8 h-8 rounded-lg bg-white border border-[#E7E8EA] flex items-center justify-center shrink-0">{icon}</span>
      <div className="min-w-0">
        <p className="text-[10px] font-bold text-[#9A9DA3]">{label}</p>
        <p className="text-xs font-bold text-[#111214] truncate mt-0.5" dir={ltr ? 'ltr' : undefined}>{value}</p>
      </div>
    </div>
  )
}
