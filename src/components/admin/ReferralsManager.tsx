'use client'

import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '@/components/AuthProvider'
import SelectList from '@/components/ui/SelectList'
import SaudiPlate from '@/components/ui/SaudiPlate'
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
} from 'react-icons/fa'
import type { DealerReferralSummary, DealerReferralCustomer } from '@/app/actions/referral'
import PageHeader from '@/components/admin/PageHeader'
import PageToolbar from '@/components/admin/PageToolbar'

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
  plate_number?: string | null
  size?: 'small' | 'medium' | 'large' | null
  status: ReferralStatus
  redeemed_at: string | null
  completed_at: string | null
  notes: string | null
  created_at: string
  referral_services?: { id: string; service_id: string; is_primary: boolean }[]
  dealer?: { business_name?: string; phone?: string }
}

const STATUS_LABELS: Record<ReferralStatus, string> = {
  created: 'جديد',
  contacted: 'تم التواصل',
  redeemed: 'مُستخدمة',
  expired: 'منتهية',
  cancelled: 'ملغاة',
  completed: 'مكتملة',
}

// Exact same status palette as BookingsManager.STATUS_CONFIG
const STATUS_BADGE: Record<ReferralStatus, string> = {
  created: 'bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE]',
  contacted: 'bg-[#FAF5FF] text-[#7C3AED] border-[#DDD6FE]',
  redeemed: 'bg-[#FFF7ED] text-[#EA580C] border-orange-500/20',
  expired: 'bg-[#FAFAF9] text-[#9A9DA3] border-[#E7E8EA]',
  cancelled: 'bg-[#F1F2F3] text-[#62666D] border-[#E7E8EA]',
  completed: 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]',
}

// Neutral stone scale for vehicle size — no overlap with status colors.
const SIZE_BADGE: Record<string, string> = {
  small: 'bg-[#FAFAF9] text-[#62666D] border-[#E7E8EA]',
  medium: 'bg-[#F1F2F3] text-[#4B5057] border-[#D9DBDF]',
  large: 'bg-[#E7E8EA] text-[#111214] border-[#C4C7CC]',
}

function statusBadge(status: ReferralStatus) {
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold border ${STATUS_BADGE[status] || 'bg-[#F7F7F5] text-[#62666D] border-[#E7E8EA]'}`}>
      {STATUS_LABELS[status] || status}
    </span>
  )
}

function sizeLabel(size?: string | null) {
  return size === 'small' ? 'صغير' : size === 'large' ? 'كبير' : size === 'medium' ? 'متوسط' : null
}

export default function ReferralsManager() {
  const { hasPermission } = useAuth()
  const canRead = hasPermission('referrals', 'read')

  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [dealerFilter, setDealerFilter] = useState<string>('all')
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [partners, setPartners] = useState<DealerReferralSummary[]>([])
  const [partnersLoading, setPartnersLoading] = useState(true)
  const [expandedPartner, setExpandedPartner] = useState<string | null>(null)
  const [collapsedPartners, setCollapsedPartners] = useState<string[]>([])

  const [selected, setSelected] = useState<ReferralRow | null>(null)
  const [loadingDetails, setLoadingDetails] = useState(false)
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

  useEffect(() => { setCollapsedPartners([]) }, [debouncedSearch, statusFilter, dealerFilter])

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

  useEffect(() => { if (canRead) loadCounts() }, [canRead, loadCounts])
  useEffect(() => { if (canRead) loadPartners() }, [canRead, loadPartners])

  const openDetails = async (r: ReferralRow) => {
    setSelected(r)
    setLoadingDetails(true)
    try {
      const { getReferral } = await import('@/app/actions/referral')
      const full = await getReferral(r.id)
      if (full) setSelected(full as unknown as ReferralRow)
    } catch { /* keep summary row */ } finally {
      setLoadingDetails(false)
    }
  }

  if (!canRead) return null

  const q = debouncedSearch.trim().toLowerCase()
  const filtering = !!(q || statusFilter !== 'all' || dealerFilter !== 'all')

  const matchesCustomer = (c: DealerReferralCustomer, dealerName: string) => {
    if (statusFilter !== 'all' && c.status !== statusFilter) return false
    if (!q) return true
    return [c.referral_code, c.customer_name, c.customer_phone, c.vin, c.car_make, c.car_model, dealerName]
      .some(v => (v || '').toLowerCase().includes(q))
  }

  const visiblePartners = partners
    .filter(p => dealerFilter === 'all' || p.id === dealerFilter)
    .map(p => ({ ...p, visibleCustomers: p.customers.filter(c => matchesCustomer(c, p.business_name)) }))
    .filter(p => !filtering || p.visibleCustomers.length > 0)

  const isExpanded = (p: { id: string; visibleCustomers: DealerReferralCustomer[] }) =>
    filtering ? !collapsedPartners.includes(p.id) : expandedPartner === p.id

  const togglePartner = (id: string) => {
    if (filtering) {
      setCollapsedPartners(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
    } else {
      setExpandedPartner(prev => prev === id ? null : id)
    }
  }

  const dealerOptions = [
    { value: 'all', label: 'كل الشركاء' },
    ...partners.map(p => ({ value: p.id, label: p.business_name })),
  ]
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
    { key: 'contacted', label: 'تم التواصل', color: 'text-[#7C3AED]' },
    { key: 'redeemed', label: 'مُستخدمة', color: 'text-[#EA580C]' },
    { key: 'completed', label: 'مكتملة', color: 'text-[#059669]' },
  ]

  return (
    <div className="space-y-4 sm:space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-[#111214] flex items-center gap-2">
          <FaHandshake className="text-[#DC2626]" /> الإحالات
        </h1>
        <p className="text-[#62666D] text-sm mt-1">متابعة الشركاء المسجّلين، و الإحالات</p>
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
            onClick={() => setStatusFilter(s.key)}
            className={`bg-white border rounded-2xl p-4 text-right transition-all ${statusFilter === s.key ? 'border-[#DC2626] shadow-sm' : 'border-[#E7E8EA] hover:border-[#D4D6DA]'}`}
          >
            <p className="text-[11px] font-bold text-[#62666D]">{s.label}</p>
            <p className={`text-2xl font-black mt-1 ${s.color}`}>{counts[s.key] ?? '—'}</p>
          </button>
        ))}
      </div>

      <PageToolbar
 count={Object.values(counts).reduce((a, b) => a + b, 0)}
 countLabel="إحالة"
>
<div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
        <div className="relative flex-1">
          <FaSearch className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9A9DA3] text-xs pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="بحث بكود الإحالة أو اسم العميل أو الجوال أو التسلسلي..."
            className="w-full bg-white border border-[#E7E8EA] rounded-xl pr-9 pl-4 py-2.5 text-sm text-[#111214] placeholder-[#9A9DA3] focus:outline-none focus:border-[#DC2626] transition-all"
            autoComplete="off"
          />
        </div>
        <div className="w-full sm:w-52">
          <SelectList value={statusFilter} onChange={v => setStatusFilter(String(v || 'all'))} options={statusOptions} placeholder="الحالة" />
        </div>
        <div className="w-full sm:w-56">
          <SelectList value={dealerFilter} onChange={v => setDealerFilter(String(v || 'all'))} options={dealerOptions} placeholder="الشريك" />
        </div>
      </div>
</PageToolbar>

      {/* ===== Registered partners with counts + collapsible customer list ===== */}
      <section className="bg-white border border-[#E7E8EA] rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-[#B91C1C] bg-[#DC2626] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-black text-black flex items-center gap-2">
            <FaBuilding className="text-black text-xs" />
            الشركاء المسجّلون في النظام
          </h2>
          <span className="text-[11px] font-bold text-black">اضغط على اسم الشريك لعرض عملائه</span>
        </div>
        {partnersLoading ? (
          <div className="flex items-center justify-center py-10"><FaSpinner className="animate-spin text-[#DC2626] text-xl" /></div>
        ) : visiblePartners.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-[#9A9DA3]">
            <FaBoxOpen className="text-3xl mb-2" />
            <p className="text-sm font-medium">{filtering ? 'لا توجد نتائج مطابقة للبحث أو الفلاتر' : 'لا يوجد شركاء مسجّلون'}</p>
            {filtering && (
              <button onClick={() => { setSearch(''); setDebouncedSearch(''); setStatusFilter('all'); setDealerFilter('all') }} className="mt-3 text-xs font-bold text-[#DC2626] hover:underline">
                مسح الفلاتر
              </button>
            )}
          </div>
        ) : visiblePartners.map(p => {
          const expanded = isExpanded(p)
          return (
            <div key={p.id} className="border-b border-[#E2E3E5] last:border-b-0">
              <button
                type="button"
                onClick={() => togglePartner(p.id)}
                className="relative w-full px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-right bg-white hover:bg-[#FAFAF9] transition-colors"
              >
                {/* Subtle red accent on the right edge when the fold is open */}
                {expanded && <span className="absolute right-0 top-3 bottom-3 w-[3px] rounded-l-full bg-[#DC2626]" />}

                {/* Right: bare small double chevrons + partner identity */}
                <div className="flex items-center gap-3 min-w-0">
                  <span className={`flex flex-col items-center -space-y-1 text-[#DC2626] transition-transform duration-200 shrink-0 ${expanded ? 'rotate-180' : 'animate-chevron-nudge'}`}>
                    <FaChevronDown className="text-[10px]" />
                    <FaChevronDown className="text-[10px]" />
                  </span>
                  <div className="min-w-0">
                    <div className="font-black text-[#111214] text-sm truncate">{p.business_name}</div>
                    <div className="text-[10px] text-[#9A9DA3] flex items-center gap-1.5 mt-0.5">
                      <span className={`w-1.5 h-1.5 rounded-full ${p.is_active ? 'bg-[#059669]' : 'bg-[#D4D6DA]'}`} />
                      <span>{p.is_active ? 'نشط' : 'غير نشط'}</span>
                      {p.phone && <><span>·</span><span dir="ltr">{p.phone}</span></>}
                    </div>
                  </div>
                </div>

                {/* Left: status badges grouped together */}
                <div className="flex flex-wrap items-center justify-end gap-1.5 text-[10px] font-bold">
                  <span className="inline-flex items-center rounded-full bg-[#111214] px-2 py-0.5 text-white whitespace-nowrap">العملاء: {p.total}</span>
                  <span className="inline-flex items-center rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 text-[#2563EB] whitespace-nowrap">جديد/تواصل: {p.created + p.contacted}</span>
                  <span className="inline-flex items-center rounded-full border border-orange-500/20 bg-[#FFF7ED] px-2 py-0.5 text-[#EA580C] whitespace-nowrap">قيد التنفيذ: {p.redeemed}</span>
                  <span className="inline-flex items-center rounded-full border border-[#A7F3D0] bg-[#ECFDF5] px-2 py-0.5 text-[#059669] whitespace-nowrap">مكتملة: {p.completed}</span>
                  <span className="inline-flex items-center rounded-full border border-[#E7E8EA] bg-[#F1F2F3] px-2 py-0.5 text-[#62666D] whitespace-nowrap">ملغاة: {p.cancelled}</span>
                  {p.expired > 0 && <span className="inline-flex items-center rounded-full border border-[#E7E8EA] bg-[#FAFAF9] px-2 py-0.5 text-[#9A9DA3] whitespace-nowrap">منتهية: {p.expired}</span>}
                  {filtering && <span className="inline-flex items-center rounded-full bg-[#DC2626] px-2 py-0.5 text-white whitespace-nowrap">المطابق: {p.visibleCustomers.length}</span>}
                </div>
              </button>

              {expanded && (
                <div className="bg-[#FCFCFB]">
                  {p.visibleCustomers.length === 0 ? (
                    <p className="text-center text-xs font-bold text-[#9A9DA3] py-8">لا يوجد عملاء محالون من هذا الشريك بعد</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table dir="rtl" className="w-full text-xs">
                        <thead>
                          <tr className="border-b border-[#E7E8EA] bg-[#F7F7F5]">
                            {['الكود', 'العميل', 'الجوال', 'السيارة', 'الرقم التسلسلي', 'اللوحة', 'الحجم', 'الحالة', 'التاريخ', 'إجراء'].map(h => (
                              <th key={h} className="text-center px-3 py-2.5 font-bold text-[#62666D] whitespace-nowrap">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {p.visibleCustomers.map(c => {
                            const carTitle = [c.car_make, c.car_model].filter(Boolean).join(' ')
                            const carSub = [c.car_year, c.car_color].filter(Boolean).join(' · ')
                            const size = sizeLabel(c.size)
                            return (
                            <tr key={c.id} className="border-b border-[#F1F2F3] last:border-b-0 hover:bg-[#FAFAF9] transition-colors">
                              <td className="text-center px-3 py-2.5 whitespace-nowrap">
                                <span className="inline-block font-bold text-[#111214]" dir="ltr">{c.referral_code}</span>
                              </td>
                              <td className="text-center px-3 py-2.5 font-bold text-[#111214] whitespace-nowrap">{c.customer_name}</td>
                              <td className="text-center px-3 py-2.5 text-[#62666D] whitespace-nowrap">
                                <span className="inline-block" dir="ltr">{c.customer_phone}</span>
                              </td>
                              <td className="text-center px-3 py-2.5 whitespace-nowrap">
                                <div className="font-bold text-[#111214]">{carTitle || '—'}</div>
                                {carSub && <div className="text-[10px] font-medium text-[#9A9DA3] mt-0.5">{carSub}</div>}
                              </td>
                              <td className="px-1 py-2.5 whitespace-nowrap">
                                {c.vin ? (
                                  <div className="w-full rounded border border-[#D9DBDF] bg-[#F1F2F3] px-2 py-1 text-center font-mono text-xs font-bold text-[#4B5057]" dir="ltr">{c.vin}</div>
                                ) : <span className="text-[#9A9DA3]">—</span>}
                              </td>
                              <td className="px-1 py-2.5 whitespace-nowrap">
                                {c.plate_number ? (
                                  <div className="w-[132px] mx-auto">
                                    <SaudiPlate plate={c.plate_number} />
                                  </div>
                                ) : <span className="text-[#9A9DA3]">—</span>}
                              </td>
                              <td className="text-center px-3 py-2.5 whitespace-nowrap">
                                {size ? (
                                  <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-bold ${SIZE_BADGE[c.size || ''] || SIZE_BADGE.medium}`}>
                                    {size}
                                  </span>
                                ) : <span className="text-[#9A9DA3]">—</span>}
                              </td>
                              <td className="text-center px-3 py-2.5 whitespace-nowrap">{statusBadge(c.status as ReferralStatus)}</td>
                              <td className="text-center px-3 py-2.5 text-[#62666D] whitespace-nowrap">{new Date(c.created_at).toLocaleDateString('en-GB')}</td>
                              <td className="text-center px-3 py-2.5 whitespace-nowrap">
                                <button
                                  onClick={() => openDetails({ ...c, dealer_id: p.id, redeemed_at: null, completed_at: null, dealer: { business_name: p.business_name }, referral_services: [] } as ReferralRow)}
                                  className="px-2.5 py-1 rounded-lg border border-[#E7E8EA] bg-white hover:bg-[#F7F7F5] font-bold text-[#111214] inline-flex items-center gap-1"
                                >
                                  <FaEye /> عرض
                                </button>
                              </td>
                            </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </section>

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
                {loadingDetails && <FaSpinner className="animate-spin text-[#DC2626] text-xs" />}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <InfoRow icon={<FaBuilding className="text-[#2563EB] text-[11px]" />} label="الوكيل" value={selected.dealer?.business_name || '—'} />
                <InfoRow icon={<FaUser className="text-[#DC2626] text-[11px]" />} label="العميل" value={selected.customer_name} />
                <InfoRow icon={<FaPhone className="text-[#059669] text-[11px]" />} label="الجوال" value={selected.customer_phone} ltr />
                <InfoRow icon={<FaCar className="text-[#7C3AED] text-[11px]" />} label="السيارة" value={[selected.car_make, selected.car_model, selected.car_year, selected.car_color].filter(Boolean).join(' ') || '—'} />
                {selected.vin && <InfoRow icon={<FaCar className="text-[#7C3AED] text-[11px]" />} label="الرقم التسلسلي" value={selected.vin} ltr />}
                {selected.size && <InfoRow icon={<FaCar className="text-[#7C3AED] text-[11px]" />} label="حجم السيارة" value={sizeLabel(selected.size) || selected.size} />}
                <InfoRow icon={<FaCalendarAlt className="text-[#D97706] text-[11px]" />} label="تاريخ الإنشاء" value={new Date(selected.created_at).toLocaleDateString('en-GB')} />
                <InfoRow icon={<FaHandshake className="text-[#0891B2] text-[11px]" />} label="عدد الخدمات" value={String(selected.referral_services?.length || 0)} />
              </div>

              {selected.plate_number && (
                <div className="bg-[#FBFBFA] border border-[#E7E8EA] rounded-xl p-4 flex flex-col items-center gap-2">
                  <p className="text-[10px] font-bold text-[#9A9DA3]">رقم اللوحة</p>
                  <SaudiPlate plate={selected.plate_number} />
                </div>
              )}

              {selected.notes && (
                <div className="bg-[#FBFBFA] border border-[#E7E8EA] rounded-xl p-4">
                  <p className="text-[10px] font-bold text-[#9A9DA3] mb-1">ملاحظات</p>
                  <p className="text-sm text-[#111214] whitespace-pre-wrap">{selected.notes}</p>
                </div>
              )}

              <div className="border-t border-[#E7E8EA] pt-4">
                <p className="text-[11px] text-[#62666D] font-medium flex items-center gap-2">
                  <FaHandshake className="text-[#D97706] shrink-0" />
                  تُحدَّث حالة الإحالة تلقائياً من حالة الحجز المرتبط بها في «إدارة الحجوزات».
                </p>
              </div>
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
