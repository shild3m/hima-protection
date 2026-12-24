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
  FaHandshake,
  FaUser,
  FaPhone,
  FaCar,
  FaCalendarAlt,
  FaBuilding,
  FaShareAlt,
  FaChevronDown,
  FaChevronLeft,
} from 'react-icons/fa'
import type { DealerReferralSummary } from '@/app/actions/referral'

type ReferralStatus = 'created' | 'contacted' | 'redeemed' | 'expired' | 'cancelled' | 'completed'

interface ReferralRow {
  id: string
  referral_code: string
  dealer_id: string
  customer_name: string
  customer_phone: string
  car_make: string | null
  car_model: string | null
  car_year: number | null
  car_color: string | null
  vin?: string | null
  size?: 'small' | 'medium' | 'large' | null
  status: ReferralStatus
  redeemed_at: string | null
  completed_at: string | null
  notes: string | null
  created_at: string
  referral_services?: { id: string; service_id: string; is_primary: boolean }[]
  dealer?: { business_name?: string; phone?: string }
}

interface DealerOption {
  id: string
  business_name: string
}

const STATUS_LABELS: Record<ReferralStatus, string> = {
  created: 'جديد',
  contacted: 'تم التواصل',
  redeemed: 'مُستخدمة',
  expired: 'منتهية',
  cancelled: 'ملغاة',
  completed: 'مكتملة',
}

const STATUS_BADGE: Record<ReferralStatus, string> = {
  created: 'bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE]',
  contacted: 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]',
  redeemed: 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]',
  expired: 'bg-[#F7F7F5] text-[#62666D] border-[#E7E8EA]',
  cancelled: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
  completed: 'bg-[#F0FDF4] text-[#16A34A] border-[#BBF7D0]',
}

const ALLOWED_TRANSITIONS: Record<ReferralStatus, ReferralStatus[]> = {
  created: ['contacted', 'cancelled'],
  contacted: ['redeemed', 'cancelled'],
  redeemed: ['completed', 'cancelled'],
  expired: [],
  cancelled: [],
  completed: [],
}

function statusBadge(status: ReferralStatus) {
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold border ${STATUS_BADGE[status] || 'bg-[#F7F7F5] text-[#62666D] border-[#E7E8EA]'}`}>
      {STATUS_LABELS[status] || status}
    </span>
  )
}

export default function ReferralsManager() {
  const { hasPermission } = useAuth()
  const canRead = hasPermission('referrals', 'read')
  const canUpdate = hasPermission('referrals', 'update')

  const [rows, setRows] = useState<ReferralRow[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [dealerFilter, setDealerFilter] = useState<string>('all')
  const [dealers, setDealers] = useState<DealerOption[]>([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [partners, setPartners] = useState<DealerReferralSummary[]>([])
  const [partnersLoading, setPartnersLoading] = useState(true)
  const [expandedPartner, setExpandedPartner] = useState<string | null>(null)

  const [selected, setSelected] = useState<ReferralRow | null>(null)
  const [statusDraft, setStatusDraft] = useState<ReferralStatus | ''>('')
  const [saving, setSaving] = useState(false)
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null)

  useEffect(() => {
    if (!notification) return
    const t = setTimeout(() => setNotification(null), 4000)
    return () => clearTimeout(t)
  }, [notification])

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300)
    return () => clearTimeout(t)
  }, [search])

  useEffect(() => { setPage(1) }, [debouncedSearch, statusFilter, dealerFilter])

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
      const { getReferrals } = await import('@/app/actions/referral')
      const res = await getReferrals(
        {
          search: debouncedSearch || undefined,
          status: statusFilter !== 'all' ? (statusFilter as ReferralStatus) : undefined,
          dealer_id: dealerFilter !== 'all' ? dealerFilter : undefined,
        },
        { field: 'created_at', direction: 'desc' },
        page,
        20,
      )
      if ('data' in res) {
        const data = (res.data || []) as ReferralRow[]
        setRows(data)
        setTotal(res.total || 0)
        setTotalPages(res.total_pages || 1)
        // derive counts from a separate unfiltered fetch only on first/all view? cheaper: compute from current page is wrong.
        // We'll fetch totals per status via separate lightweight calls.
      }
    } finally {
      setLoading(false)
    }
  }, [debouncedSearch, statusFilter, dealerFilter, page])

  const loadCounts = useCallback(async () => {
    try {
      const { getReferrals } = await import('@/app/actions/referral')
      const statuses: (ReferralStatus | 'all')[] = ['all', 'created', 'contacted', 'redeemed', 'completed', 'cancelled']
      const results = await Promise.all(
        statuses.map(s => getReferrals(s === 'all' ? {} : { status: s }, { field: 'created_at', direction: 'desc' }, 1, 1))
      )
      const next: Record<string, number> = {}
      statuses.forEach((s, i) => { next[s] = (results[i] as { total?: number }).total || 0 })
      setCounts(next)
    } catch { /* ignore */ }
  }, [])

  const loadPartners = useCallback(async () => {
    setPartnersLoading(true)
    try {
      const { getDealerReferralSummary } = await import('@/app/actions/referral')
      const res = await getDealerReferralSummary()
      if (res.success) setPartners(res.data || [])
    } catch { /* ignore */ } finally {
      setPartnersLoading(false)
    }
  }, [])

  useEffect(() => { if (canRead) load() }, [canRead, load])
  useEffect(() => { if (canRead) loadCounts() }, [canRead, loadCounts])
  useEffect(() => { if (canRead) loadPartners() }, [canRead, loadPartners])

  const openDetails = (r: ReferralRow) => {
    setSelected(r)
    const next = ALLOWED_TRANSITIONS[r.status] || []
    setStatusDraft(next.length === 1 ? next[0] : '')
  }

  const handleStatusChange = async () => {
    if (!selected || !statusDraft) return
    setSaving(true)
    try {
      if (statusDraft === 'redeemed') {
        const { redeemReferral } = await import('@/app/actions/referral')
        const res = await redeemReferral(selected.id)
        if (res.success) {
          setNotification({ type: 'success', message: 'تم تأكيد استخدام الإحالة بنجاح' })
          setSelected(null)
          await Promise.all([load(), loadCounts(), loadPartners()])
        } else {
          setNotification({ type: 'error', message: res.error || 'فشل تأكيد الاستخدام' })
        }
      } else {
        const { updateReferralStatus } = await import('@/app/actions/referral')
        const res = await updateReferralStatus(selected.id, statusDraft)
        if (res.success) {
          setNotification({ type: 'success', message: 'تم تحديث حالة الإحالة' })
          setSelected(null)
          await Promise.all([load(), loadCounts(), loadPartners()])
        } else {
          setNotification({ type: 'error', message: res.error || 'فشل تحديث الحالة' })
        }
      }
    } finally {
      setSaving(false)
    }
  }

  if (!canRead) return null

  const dealerOptions = [{ value: 'all', label: 'كل الوكلاء' }, ...dealers.map(d => ({ value: d.id, label: d.business_name }))]
  const statusOptions = [
    { value: 'all', label: 'كل الحالات' },
    { value: 'created', label: 'جديد' },
    { value: 'contacted', label: 'تم التواصل' },
    { value: 'redeemed', label: 'مُستخدمة' },
    { value: 'completed', label: 'مكتملة' },
    { value: 'cancelled', label: 'ملغاة' },
    { value: 'expired', label: 'منتهية' },
  ]

  const summary = [
    { key: 'all', label: 'الإجمالي', color: 'text-[#111214]' },
    { key: 'created', label: 'جديدة', color: 'text-[#2563EB]' },
    { key: 'contacted', label: 'تم التواصل', color: 'text-[#D97706]' },
    { key: 'redeemed', label: 'مُستخدمة', color: 'text-[#059669]' },
    { key: 'completed', label: 'مكتملة', color: 'text-[#16A34A]' },
  ]

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-[#111214] flex items-center gap-2">
          <FaHandshake className="text-[#DC2626]" /> الإحالات
        </h1>
        <p className="text-[#62666D] text-sm mt-1">متابعة الشركاء المسجّلين، أعداد عملائهم، وكل الإحالات من مكان واحد</p>
      </div>

      {notification && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-bold border ${notification.type === 'success' ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]' : 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'}`}>
          {notification.type === 'success' ? <FaCheckCircle /> : <FaExclamationTriangle />}
          {notification.message}
        </div>
      )}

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

      {/* ===== Registered partners with counts + collapsible customer list ===== */}
      <section className="bg-white border border-[#E7E8EA] rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[#E7E8EA] bg-[#F7F7F5] flex items-center justify-between gap-2">
          <h2 className="text-sm font-black text-[#111214] flex items-center gap-2">
            <FaBuilding className="text-[#DC2626] text-xs" />
            الشركاء المسجّلون في النظام
          </h2>
          <span className="text-[11px] font-bold text-[#62666D]">اضغط على اسم الشريك لعرض عملائه</span>
        </div>
        {partnersLoading ? (
          <div className="flex items-center justify-center py-10"><FaSpinner className="animate-spin text-[#DC2626] text-xl" /></div>
        ) : partners.length === 0 ? (
          <div className="text-center py-10 text-sm font-bold text-[#9A9DA3]">لا يوجد شركاء مسجّلون</div>
        ) : partners.map(p => (
          <div key={p.id} className="border-b border-[#E7E8EA] last:border-b-0">
            <button
              type="button"
              onClick={() => setExpandedPartner(prev => prev === p.id ? null : p.id)}
              className="w-full px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-right hover:bg-[#FAFAF9] transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {expandedPartner === p.id
                  ? <FaChevronDown className="text-[#DC2626] text-xs shrink-0" />
                  : <FaChevronLeft className="text-[#9A9DA3] text-xs shrink-0" />}
                <span className="w-9 h-9 rounded-xl bg-[#DC2626]/10 text-[#DC2626] flex items-center justify-center text-xs shrink-0">
                  <FaBuilding />
                </span>
                <div className="min-w-0">
                  <div className="font-black text-[#111214] text-sm truncate">{p.business_name}</div>
                  <div className="text-[11px] text-[#9A9DA3] flex items-center gap-2">
                    {p.phone && <span dir="ltr">{p.phone}</span>}
                    <span>{p.is_active ? 'نشط' : 'غير نشط'}</span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                <span className="bg-[#111214] text-white rounded-lg px-2.5 py-1">العملاء المحالين: {p.total}</span>
                <span className="bg-[#EFF6FF] text-[#2563EB] rounded-lg px-2.5 py-1">جديد/تواصل: {p.created + p.contacted}</span>
                <span className="bg-[#FFFBEB] text-[#D97706] rounded-lg px-2.5 py-1">قيد التنفيذ: {p.redeemed}</span>
                <span className="bg-[#ECFDF5] text-[#059669] rounded-lg px-2.5 py-1">مكتملة: {p.completed}</span>
                <span className="bg-[#FEF2F2] text-[#DC2626] rounded-lg px-2.5 py-1">ملغاة: {p.cancelled}</span>
                {p.expired > 0 && <span className="bg-[#F7F7F5] text-[#62666D] rounded-lg px-2.5 py-1">منتهية: {p.expired}</span>}
              </div>
            </button>

            {expandedPartner === p.id && (
              <div className="border-t border-[#E7E8EA] bg-[#FCFCFB] px-4 py-4">
                {p.customers.length === 0 ? (
                  <p className="text-center text-xs font-bold text-[#9A9DA3] py-6">لا يوجد عملاء محالون من هذا الشريك بعد</p>
                ) : (
                  <div className="overflow-x-auto bg-white border border-[#E7E8EA] rounded-xl">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[#E7E8EA] bg-[#F7F7F5]">
                          <th className="text-right px-3 py-2.5 font-bold text-[#62666D]">الكود</th>
                          <th className="text-right px-3 py-2.5 font-bold text-[#62666D]">العميل</th>
                          <th className="text-right px-3 py-2.5 font-bold text-[#62666D]">الجوال</th>
                          <th className="text-right px-3 py-2.5 font-bold text-[#62666D]">السيارة / التسلسلي / الحجم</th>
                          <th className="text-right px-3 py-2.5 font-bold text-[#62666D]">الحالة</th>
                          <th className="text-right px-3 py-2.5 font-bold text-[#62666D]">التاريخ</th>
                          <th className="text-right px-3 py-2.5 font-bold text-[#62666D]">إجراء</th>
                        </tr>
                      </thead>
                      <tbody>
                        {p.customers.map(c => (
                          <tr key={c.id} className="border-b border-[#F1F2F3] last:border-b-0 hover:bg-[#FAFAF9]">
                            <td className="px-3 py-2.5 font-bold text-[#111214] whitespace-nowrap" dir="ltr">{c.referral_code}</td>
                            <td className="px-3 py-2.5 font-bold text-[#111214]">{c.customer_name}</td>
                            <td className="px-3 py-2.5 text-[#62666D] whitespace-nowrap" dir="ltr">{c.customer_phone}</td>
                            <td className="px-3 py-2.5 text-[#62666D]">
                              <div>{[c.car_make, c.car_model, c.car_year, c.car_color].filter(Boolean).join(' ') || '—'}</div>
                              {(c.vin || c.size) && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {c.vin && <span className="bg-[#F7F7F5] rounded-md px-1.5 py-0.5 font-bold text-[#62666D]" dir="ltr">{c.vin}</span>}
                                  {c.size && <span className="bg-[#F7F7F5] rounded-md px-1.5 py-0.5 font-bold text-[#62666D]">{c.size === 'small' ? 'صغير' : c.size === 'large' ? 'كبير' : 'متوسط'}</span>}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5">{statusBadge(c.status as ReferralStatus)}</td>
                            <td className="px-3 py-2.5 text-[#62666D] whitespace-nowrap">{new Date(c.created_at).toLocaleDateString('en-GB')}</td>
                            <td className="px-3 py-2.5">
                              <button
                                onClick={() => openDetails({ ...c, dealer_id: p.id, redeemed_at: null, completed_at: null, dealer: { business_name: p.business_name }, referral_services: [] } as ReferralRow)}
                                className="px-2.5 py-1 rounded-lg border border-[#E7E8EA] bg-white hover:bg-[#F7F7F5] font-bold text-[#111214] inline-flex items-center gap-1"
                              >
                                <FaEye /> عرض
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </section>

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
        <div className="relative flex-1">
          <FaSearch className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9A9DA3] text-xs" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="بحث بكود الإحالة أو اسم العميل أو الجوال..."
            className="w-full bg-white border border-[#E7E8EA] rounded-xl pr-9 pl-4 py-2.5 text-sm text-[#111214] placeholder-[#9A9DA3] focus:outline-none focus:border-[#DC2626] transition-all"
            autoComplete="off"
          />
        </div>
        <div className="w-full sm:w-52">
          <SelectList value={statusFilter} onChange={v => setStatusFilter(String(v || 'all'))} options={statusOptions} placeholder="الحالة" />
        </div>
        <div className="w-full sm:w-56">
          <SelectList value={dealerFilter} onChange={v => setDealerFilter(String(v || 'all'))} options={dealerOptions} placeholder="الوكيل" />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <FaSpinner className="animate-spin text-[#DC2626] text-2xl" />
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-[#9A9DA3]">
          <FaBoxOpen className="text-4xl mb-3" />
          <p className="text-sm font-medium">لا توجد إحالات</p>
        </div>
      ) : (
        <div className="bg-white border border-[#E7E8EA] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E7E8EA] bg-[#F7F7F5]">
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">الكود</th>
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">الوكيل</th>
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">العميل</th>
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">الجوال</th>
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">السيارة</th>
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">الحالة</th>
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">التاريخ</th>
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">إجراء</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id} className="border-b border-[#E7E8EA] hover:bg-[#F7F7F5]/50 transition-colors">
                    <td className="px-4 py-3 font-bold text-[#111214] whitespace-nowrap" dir="ltr">{r.referral_code}</td>
                    <td className="px-4 py-3 text-[#62666D]">{r.dealer?.business_name || '—'}</td>
                    <td className="px-4 py-3 font-bold text-[#111214]">{r.customer_name}</td>
                    <td className="px-4 py-3 text-[#62666D]" dir="ltr">{r.customer_phone}</td>
                    <td className="px-4 py-3 text-[#62666D]">{[r.car_make, r.car_model, r.car_year].filter(Boolean).join(' ') || '—'}</td>
                    <td className="px-4 py-3">{statusBadge(r.status)}</td>
                    <td className="px-4 py-3 text-[#62666D] text-xs whitespace-nowrap">{new Date(r.created_at).toLocaleDateString('en-GB')}</td>
                    <td className="px-4 py-3">
                      <button onClick={() => openDetails(r)} className="px-3 py-1.5 rounded-lg border border-[#E7E8EA] bg-white hover:bg-[#F7F7F5] text-xs font-bold text-[#111214] inline-flex items-center gap-1.5">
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

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setSelected(null)}>
          <div className="bg-white border border-[#E7E8EA] rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-[#E7E8EA] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#DC2626]/10 flex items-center justify-center">
                  <FaShareAlt className="text-[#DC2626]" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#111214]">تفاصيل الإحالة</h3>
                  <p className="text-[11px] text-[#9A9DA3] font-medium mt-0.5" dir="ltr">{selected.referral_code}</p>
                </div>
              </div>
              <button onClick={() => setSelected(null)} className="text-[#9A9DA3] hover:text-[#111214] p-1.5 rounded-lg hover:bg-[#F1F2F3]" aria-label="إغلاق">
                <FaTimes />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto max-h-[calc(85vh-88px)]">
              <div className="flex flex-wrap items-center gap-2">
                {statusBadge(selected.status)}
                <span className="text-[11px] text-[#9A9DA3]">أنشئت: {new Date(selected.created_at).toLocaleDateString('en-GB')}</span>
                {selected.redeemed_at && <span className="text-[11px] text-[#059669] font-bold">استُخدمت: {new Date(selected.redeemed_at).toLocaleDateString('en-GB')}</span>}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <InfoRow icon={<FaBuilding className="text-[#2563EB] text-[11px]" />} label="الوكيل" value={selected.dealer?.business_name || '—'} />
                <InfoRow icon={<FaUser className="text-[#DC2626] text-[11px]" />} label="العميل" value={selected.customer_name} />
                <InfoRow icon={<FaPhone className="text-[#059669] text-[11px]" />} label="الجوال" value={selected.customer_phone} ltr />
                <InfoRow icon={<FaCar className="text-[#7C3AED] text-[11px]" />} label="السيارة" value={[selected.car_make, selected.car_model, selected.car_year, selected.car_color].filter(Boolean).join(' ') || '—'} />
                {selected.vin && <InfoRow icon={<FaCar className="text-[#7C3AED] text-[11px]" />} label="الرقم التسلسلي" value={selected.vin} ltr />}
                {selected.size && <InfoRow icon={<FaCar className="text-[#7C3AED] text-[11px]" />} label="حجم السيارة" value={selected.size === 'small' ? 'صغير' : selected.size === 'large' ? 'كبير' : 'متوسط'} />}
                <InfoRow icon={<FaCalendarAlt className="text-[#D97706] text-[11px]" />} label="تاريخ الإنشاء" value={new Date(selected.created_at).toLocaleDateString('en-GB')} />
                <InfoRow icon={<FaHandshake className="text-[#0891B2] text-[11px]" />} label="عدد الخدمات" value={String(selected.referral_services?.length || 0)} />
              </div>

              {selected.notes && (
                <div className="bg-[#FBFBFA] border border-[#E7E8EA] rounded-xl p-4">
                  <p className="text-[10px] font-bold text-[#9A9DA3] mb-1">ملاحظات</p>
                  <p className="text-sm text-[#111214] whitespace-pre-wrap">{selected.notes}</p>
                </div>
              )}

              {canUpdate && (ALLOWED_TRANSITIONS[selected.status] || []).length > 0 && (
                <div className="border-t border-[#E7E8EA] pt-4">
                  <p className="text-xs font-bold text-[#111214] mb-2">تحديث الحالة</p>
                  <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                    <div className="flex-1">
                      <SelectList
                        value={statusDraft}
                        onChange={v => setStatusDraft(String(v || '') as ReferralStatus | '')}
                        options={(ALLOWED_TRANSITIONS[selected.status] || []).map(s => ({ value: s, label: STATUS_LABELS[s] }))}
                        placeholder="اختر الحالة الجديدة"
                      />
                    </div>
                    <button
                      onClick={handleStatusChange}
                      disabled={saving || !statusDraft}
                      className="px-5 py-2.5 bg-[#DC2626] hover:bg-[#9B1B30] disabled:opacity-50 text-white rounded-xl text-sm font-bold transition-all inline-flex items-center justify-center gap-2"
                    >
                      {saving ? <FaSpinner className="animate-spin" /> : <FaCheckCircle />}
                      {statusDraft === 'redeemed' ? 'تأكيد الاستخدام' : 'حفظ الحالة'}
                    </button>
                  </div>
                  {statusDraft === 'redeemed' && (
                    <p className="text-[11px] text-[#D97706] mt-2 font-medium">تأكيد الاستخدام ينفّذ تدفّق الاسترداد (والعمولة إن وُجدت) ولا يمكن التراجع عنه.</p>
                  )}
                </div>
              )}

              {canUpdate && (ALLOWED_TRANSITIONS[selected.status] || []).length === 0 && (
                <div className="border-t border-[#E7E8EA] pt-4">
                  <p className="text-[11px] text-[#9A9DA3] font-medium">هذه الإحالة في حالة نهائية ولا تقبل تغيير الحالة.</p>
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
