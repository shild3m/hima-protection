'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase/client'
import {
  FaHandshake,
  FaSignOutAlt,
  FaMoneyBillWave,
  FaClock,
  FaCheckCircle,
  FaExchangeAlt,
  FaBoxOpen,
  FaSpinner,
  FaSearch,
  FaCalendarAlt,
  FaUserPlus,
  FaUsers,
  FaPhone,
  FaCar,
} from 'react-icons/fa'
import SelectList from '@/components/ui/SelectList'
import SaudiPlate from '@/components/ui/SaudiPlate'
import { getMyCommissions, getMyCommissionStats } from '@/app/actions/commission'
import { getMyReferrals } from '@/app/actions/referral'
import type { CommissionStatus, CommissionWithDetails, ReferralStatus, ReferralWithServices } from '@/lib/types'

const STATUS_LABELS: Record<CommissionStatus, string> = {
  pending: 'قيد الانتظار',
  approved: 'معتمدة',
  paid: 'مدفوعة',
  cancelled: 'ملغاة',
}

const STATUS_BADGE: Record<CommissionStatus, string> = {
  pending: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  approved: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
  paid: 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]',
  cancelled: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]',
}

const STATUS_OPTIONS = [
  { value: 'all', label: 'كل الحالات' },
  { value: 'pending', label: 'قيد الانتظار' },
  { value: 'approved', label: 'معتمدة' },
  { value: 'paid', label: 'مدفوعة' },
  { value: 'cancelled', label: 'ملغاة' },
]

// نفس أسماء وألوان حالات الحجوزات (BookingsManager.STATUS_CONFIG) بالضبط
const REFERRAL_LABELS: Record<ReferralStatus, string> = {
  created: 'جديد',
  contacted: 'تم التواصل',
  redeemed: 'قيد التنفيذ',
  expired: 'منتهية',
  cancelled: 'ملغي',
  completed: 'مكتمل',
}

const REFERRAL_BADGE: Record<ReferralStatus, string> = {
  created: 'bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE]',
  contacted: 'bg-[#FAF5FF] text-[#7C3AED] border-[#DDD6FE]',
  redeemed: 'bg-[#FFF7ED] text-[#EA580C] border-orange-500/20',
  expired: 'bg-[#F7F7F5] text-[#62666D] border-[#E7E8EA]',
  cancelled: 'bg-[#F1F2F3] text-[#62666D] border-[#E7E8EA]',
  completed: 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]',
}

const SIZE_LABELS: Record<string, string> = {
  small: 'صغيرة',
  medium: 'متوسطة',
  large: 'كبيرة',
}

function money(value: number) {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value || 0)
}

const EMPTY_STATS = {
  total: 0,
  pending: 0,
  approved: 0,
  paid: 0,
  cancelled: 0,
  pending_amount: 0,
  approved_amount: 0,
  paid_amount: 0,
}

export default function PartnerPortal({ businessName }: { businessName: string }) {
  const router = useRouter()
  const [rows, setRows] = useState<CommissionWithDetails[]>([])
  const [stats, setStats] = useState(EMPTY_STATS)
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [loggingOut, setLoggingOut] = useState(false)
  const [customers, setCustomers] = useState<ReferralWithServices[]>([])
  const [customerSearch, setCustomerSearch] = useState('')
  const [customerPage, setCustomerPage] = useState(1)
  const [customerTotalPages, setCustomerTotalPages] = useState(1)
  const [customerTotal, setCustomerTotal] = useState(0)
  const [customersLoading, setCustomersLoading] = useState(true)

  useEffect(() => { setPage(1) }, [statusFilter, search])
  useEffect(() => { setCustomerPage(1) }, [customerSearch])

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      try {
        const [result, s] = await Promise.all([
          getMyCommissions(
            {
              ...(statusFilter === 'all' ? {} : { status: statusFilter as CommissionStatus }),
              ...(search.trim() ? { search: search.trim() } : {}),
            },
            { field: 'created_at', direction: 'desc' },
            page,
            20,
          ),
          getMyCommissionStats(),
        ])
        if (cancelled) return
        setRows(result.data || [])
        setTotal(result.total || 0)
        setTotalPages(result.total_pages || 1)
        setStats(s)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [statusFilter, search, page])

  useEffect(() => {
    let cancelled = false
    async function load() {
      setCustomersLoading(true)
      try {
        const res = await getMyReferrals(
          customerSearch.trim() ? { search: customerSearch.trim() } : {},
          { field: 'created_at', direction: 'desc' },
          customerPage,
          10,
        )
        if (cancelled) return
        setCustomers(res.data || [])
        setCustomerTotal(res.total || 0)
        setCustomerTotalPages(res.total_pages || 1)
      } finally {
        if (!cancelled) setCustomersLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [customerSearch, customerPage])

  async function logout() {
    setLoggingOut(true)
    const supabase = createClient()
    await supabase.auth.signOut()
    router.replace('/dealer-login')
  }

  const summary = [
    {
      label: 'إجمالي العمولات',
      value: money(stats.pending_amount + stats.approved_amount + stats.paid_amount),
      sub: `${stats.total} عمولة`,
      icon: <FaMoneyBillWave />,
      color: 'text-[#111214]',
      bg: 'bg-[#C4121A]/10 text-[#C4121A]',
    },
    {
      label: 'قيد الانتظار',
      value: money(stats.pending_amount),
      sub: `${stats.pending} عمولة`,
      icon: <FaClock />,
      color: 'text-[#B45309]',
      bg: 'bg-[#FFFBEB] text-[#D97706]',
    },
    {
      label: 'معتمدة',
      value: money(stats.approved_amount),
      sub: `${stats.approved} عمولة`,
      icon: <FaCheckCircle />,
      color: 'text-[#1D4ED8]',
      bg: 'bg-[#EFF6FF] text-[#2563EB]',
    },
    {
      label: 'مدفوعة',
      value: money(stats.paid_amount),
      sub: `${stats.paid} عمولة`,
      icon: <FaExchangeAlt />,
      color: 'text-[#047857]',
      bg: 'bg-[#ECFDF5] text-[#059669]',
    },
  ]

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#111214]" dir="rtl">
      {/* Header */}
      <header className="bg-white border-b border-[#E7E8EA] sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-18 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#C4121A] flex items-center justify-center shrink-0 shadow-sm">
              <FaHandshake className="text-white text-lg" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black text-[#111214]">بوابة الشركاء</div>
              <div className="text-[11px] text-[#9A9DA3] truncate">{businessName}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/partner/new-customer"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#C4121A] hover:bg-[#9E0E15] text-white text-xs font-bold transition-all shadow-sm"
            >
              <FaUserPlus className="text-[11px]" /> إضافة عميل جديد
            </Link>
            <button
              onClick={logout}
              disabled={loggingOut}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#E7E8EA] bg-white hover:bg-[#FEF2F2] hover:border-[#FECACA] hover:text-[#DC2626] text-xs font-bold text-[#62666D] transition-all disabled:opacity-50"
            >
              <FaSignOutAlt className="text-[11px]" /> تسجيل الخروج
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-5 sm:px-8 py-8 space-y-6">
        {/* Hero */}
        <div className="relative overflow-hidden rounded-3xl bg-[#141518] text-white p-7 sm:p-9">
          <div className="absolute inset-0 bg-gradient-to-l from-[#C4121A]/25 via-transparent to-transparent" />
          <div className="absolute -left-16 -top-24 w-72 h-72 rounded-full bg-[#C4121A]/15 blur-3xl" />
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-2 text-[11px] font-bold text-[#FCA5A5] bg-[#C4121A]/15 border border-[#C4121A]/25 rounded-full px-3 py-1 mb-4">
                <FaHandshake className="text-[10px]" /> حساب الشريك
              </span>
              <h1 className="text-2xl sm:text-3xl font-black">عمولاتي</h1>
              <p className="text-sm text-[#A8ABB4] mt-2">متابعة عملائك وعمولاتك وحالة اعتمادها وصرفها في مكان واحد</p>
            </div>
            <div className="bg-white/5 border border-white/10 rounded-2xl px-5 py-3 backdrop-blur-sm">
              <div className="text-[11px] text-[#A8ABB4]">الشريك</div>
              <div className="text-sm font-black text-white mt-0.5">{businessName}</div>
            </div>
          </div>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {summary.map(s => (
            <div key={s.label} className="bg-white border border-[#E7E8EA] rounded-2xl p-5 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <span className={`w-11 h-11 rounded-xl flex items-center justify-center text-lg ${s.bg}`}>{s.icon}</span>
                <span className="text-[11px] font-bold text-[#9A9DA3]">{s.sub}</span>
              </div>
              <p className="text-xs font-bold text-[#62666D] mt-4">{s.label}</p>
              <p className={`text-2xl font-black mt-1 ${s.color}`} dir="ltr">
                {s.value} <span className="text-xs font-bold text-[#9A9DA3]">ر.س</span>
              </p>
            </div>
          ))}
        </div>

        {/* Customers / Referrals */}
        <section className="bg-white border border-[#E7E8EA] rounded-2xl shadow-sm overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-[#E7E8EA]">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-[#C4121A]/10 text-[#C4121A] flex items-center justify-center text-sm">
                <FaUsers />
              </span>
              <div>
                <h2 className="text-sm font-black text-[#111214]">عملائي</h2>
                <p className="text-[11px] text-[#9A9DA3]">العملاء والإحالات المسجّلة باسمك ({customerTotal})</p>
              </div>
            </div>
            <div className="relative w-full sm:w-72">
              <FaSearch className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9A9DA3] text-xs pointer-events-none" />
              <input
                type="text"
                value={customerSearch}
                onChange={e => setCustomerSearch(e.target.value)}
                placeholder="بحث باسم العميل أو كود الإحالة..."
                className="w-full h-10 bg-white border border-[#E7E8EA] rounded-xl pr-9 pl-3 text-xs focus:outline-none focus:border-[#C4121A] focus:ring-4 focus:ring-[#C4121A]/10 transition-all"
                autoComplete="off"
              />
            </div>
          </div>

          {customersLoading ? (
            <div className="flex items-center justify-center py-12"><FaSpinner className="animate-spin text-[#C4121A] text-xl" /></div>
          ) : customers.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-[#9A9DA3]">
              <FaUsers className="text-3xl mb-2" />
              <p className="text-sm font-bold text-[#62666D]">{customerSearch ? 'لا يوجد عملاء مطابقون للبحث' : 'لم تسجّل أي عميل بعد'}</p>
              {!customerSearch && (
                <Link
                  href="/partner/new-customer"
                  className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#C4121A] hover:bg-[#9E0E15] text-white text-xs font-bold transition-colors"
                >
                  <FaUserPlus className="text-[11px]" /> إضافة عميل جديد
                </Link>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#991B1B] bg-[#991B1B]">
                    <th className="text-center px-4 py-3 text-[11px] font-bold text-white">كود الإحالة</th>
                    <th className="text-center px-4 py-3 text-[11px] font-bold text-white">العميل</th>
                    <th className="text-center px-4 py-3 text-[11px] font-bold text-white">السيارة</th>
                    <th className="text-center px-4 py-3 text-[11px] font-bold text-white">الرقم التسلسلي</th>
                    <th className="text-center px-4 py-3 text-[11px] font-bold text-white">اللوحة</th>
                    <th className="text-center px-4 py-3 text-[11px] font-bold text-white">الحجم</th>
                    <th className="text-center px-4 py-3 text-[11px] font-bold text-white">الحالة</th>
                    <th className="text-center px-4 py-3 text-[11px] font-bold text-white">التاريخ</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map(c => {
                    const car = [c.car_make, c.car_model, c.car_year, c.car_color].filter(Boolean).join(' ')
                    return (
                      <tr key={c.id} className="border-b border-[#F1F2F3] hover:bg-[#FAFAF9] transition-colors">
                        <td className="px-4 py-3.5 text-center font-bold text-[#111214] whitespace-nowrap" dir="ltr">{c.referral_code}</td>
                        <td className="px-4 py-3.5 text-center">
                          <div className="font-bold text-[#111214]">{c.customer_name}</div>
                          <div className="text-[11px] text-[#9A9DA3] inline-flex items-center justify-center gap-1.5" dir="ltr"><FaPhone className="text-[9px]" />{c.customer_phone}</div>
                        </td>
                        <td className="px-4 py-3.5 text-center text-xs text-[#62666D]">
                          {car ? (
                            <span className="inline-flex items-center justify-center gap-1.5">
                              <FaCar className="text-[10px] text-[#9A9DA3] shrink-0" />
                              <span>{car}</span>
                            </span>
                          ) : (
                            <span className="text-[#9A9DA3]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          {c.vin ? (
                            <span className="inline-block bg-[#F7F7F5] rounded-lg px-2 py-0.5 text-xs font-bold text-[#62666D]" dir="ltr">{c.vin}</span>
                          ) : (
                            <span className="text-xs text-[#9A9DA3]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          {c.plate_number ? (
                            <div className="w-[132px] mx-auto">
                              <SaudiPlate plate={c.plate_number} />
                            </div>
                          ) : (
                            <span className="text-xs text-[#9A9DA3]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          {c.size ? (
                            <span className="inline-block bg-[#F7F7F5] rounded-lg px-2 py-0.5 text-xs font-bold text-[#62666D]">{SIZE_LABELS[c.size] || c.size}</span>
                          ) : (
                            <span className="text-xs text-[#9A9DA3]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold border ${REFERRAL_BADGE[c.status] || 'bg-[#F7F7F5] text-[#62666D] border-[#E7E8EA]'}`}>
                            {REFERRAL_LABELS[c.status] || c.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-center text-xs text-[#62666D] whitespace-nowrap">
                          <span className="inline-flex items-center justify-center gap-1.5"><FaCalendarAlt className="text-[10px] text-[#9A9DA3]" />{new Date(c.created_at).toLocaleDateString('en-GB')}</span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          {customerTotalPages > 1 && (
            <div className="flex items-center justify-between gap-3 px-5 py-3 border-t border-[#E7E8EA] text-xs text-[#62666D]">
              <span>الإجمالي: <span className="font-bold text-[#111214]">{customerTotal}</span></span>
              <div className="flex items-center gap-2">
                <button disabled={customerPage <= 1} onClick={() => setCustomerPage(p => p - 1)} className="px-3 py-1.5 rounded-lg border border-[#E7E8EA] disabled:opacity-40 hover:bg-[#F7F7F5] font-bold transition-all">السابق</button>
                <span className="font-bold text-[#111214] px-2">{customerPage} / {customerTotalPages}</span>
                <button disabled={customerPage >= customerTotalPages} onClick={() => setCustomerPage(p => p + 1)} className="px-3 py-1.5 rounded-lg border border-[#E7E8EA] disabled:opacity-40 hover:bg-[#F7F7F5] font-bold transition-all">التالي</button>
              </div>
            </div>
          )}
        </section>

        <div className="flex items-center gap-2.5 pt-2">
          <span className="w-9 h-9 rounded-xl bg-[#C4121A]/10 text-[#C4121A] flex items-center justify-center text-sm"><FaMoneyBillWave /></span>
          <div>
            <h2 className="text-sm font-black text-[#111214]">عمولاتي</h2>
            <p className="text-[11px] text-[#9A9DA3]">تظهر العمولة بعد اكتمال الإحالة ({total})</p>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white border border-[#E7E8EA] rounded-2xl p-4 shadow-sm">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-6">
              <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">بحث</label>
              <div className="relative">
                <FaSearch className="absolute right-3 top-1/2 -translate-y-1/2 text-[#9A9DA3] text-xs pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="بحث باسم العميل أو كود الإحالة..."
                  className="w-full h-11 bg-white border border-[#E7E8EA] rounded-xl shadow-sm pr-9 pl-3 text-sm text-[#111214] placeholder-[#9A9DA3] focus:outline-none focus:border-[#C4121A] focus:ring-4 focus:ring-[#C4121A]/10 transition-all"
                  autoComplete="off"
                />
              </div>
            </div>
            <div className="sm:col-span-3">
              <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">الحالة</label>
              <SelectList value={statusFilter} onChange={v => setStatusFilter(String(v || 'all'))} options={STATUS_OPTIONS} placeholder="كل الحالات" />
            </div>
            {(search || statusFilter !== 'all') && (
              <div className="sm:col-span-3 flex justify-end">
                <button
                  onClick={() => { setSearch(''); setStatusFilter('all'); setPage(1) }}
                  className="h-11 px-4 rounded-xl text-xs font-bold text-[#C4121A] hover:bg-[#FEF2F2] transition-all"
                >
                  مسح الفلاتر
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <div className="flex items-center justify-center py-20 bg-white border border-[#E7E8EA] rounded-2xl">
            <FaSpinner className="animate-spin text-[#C4121A] text-2xl" />
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 bg-white border border-[#E7E8EA] rounded-2xl text-[#9A9DA3]">
            <FaBoxOpen className="text-4xl mb-3" />
            <p className="text-sm font-bold text-[#62666D]">لا توجد عمولات مطابقة</p>
            <p className="text-xs mt-1">ستظهر عمولاتك هنا بعد اكتمال الإحالات المسجّلة باسمك</p>
            <Link
              href="/partner/new-customer"
              className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#C4121A] hover:bg-[#9E0E15] text-white text-xs font-bold transition-colors"
            >
              <FaUserPlus className="text-[11px]" /> إضافة عميل جديد
            </Link>
          </div>
        ) : (
          <div className="bg-white border border-[#E7E8EA] rounded-2xl overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E7E8EA] bg-[#FAFAF9]">
                    <th className="text-right px-5 py-3.5 text-[11px] font-bold text-[#62666D]">كود الإحالة</th>
                    <th className="text-right px-5 py-3.5 text-[11px] font-bold text-[#62666D]">العميل</th>
                    <th className="text-right px-5 py-3.5 text-[11px] font-bold text-[#62666D]">الخدمة</th>
                    <th className="text-right px-5 py-3.5 text-[11px] font-bold text-[#62666D]">المبلغ</th>
                    <th className="text-right px-5 py-3.5 text-[11px] font-bold text-[#62666D]">الحالة</th>
                    <th className="text-right px-5 py-3.5 text-[11px] font-bold text-[#62666D]">تاريخ الإنشاء</th>
                    <th className="text-right px-5 py-3.5 text-[11px] font-bold text-[#62666D]">تاريخ الصرف</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(c => (
                    <tr key={c.id} className="border-b border-[#F1F2F3] hover:bg-[#FAFAF9] transition-colors">
                      <td className="px-5 py-4 font-bold text-[#111214] whitespace-nowrap" dir="ltr">{c.referral?.referral_code || '—'}</td>
                      <td className="px-5 py-4 text-[#62666D]">{c.referral?.customer_name || '—'}</td>
                      <td className="px-5 py-4 text-[#62666D]">{c.service?.name || '—'}</td>
                      <td className="px-5 py-4 font-black text-[#111214] whitespace-nowrap" dir="ltr">
                        {money(c.calculated_amount)} <span className="text-[10px] font-bold text-[#9A9DA3]">ر.س</span>
                      </td>
                      <td className="px-5 py-4">
                        <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold border ${STATUS_BADGE[c.status] || 'bg-[#F7F7F5] text-[#62666D] border-[#E7E8EA]'}`}>
                          {STATUS_LABELS[c.status] || c.status}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-[#62666D] text-xs whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5"><FaCalendarAlt className="text-[10px] text-[#9A9DA3]" />{new Date(c.created_at).toLocaleDateString('en-GB')}</span>
                      </td>
                      <td className="px-5 py-4 text-[#62666D] text-xs whitespace-nowrap">{c.paid_at ? new Date(c.paid_at).toLocaleDateString('en-GB') : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-t border-[#E7E8EA] text-xs text-[#62666D]">
              <span>إجمالي النتائج: <span className="font-bold text-[#111214]">{total}</span></span>
              <div className="flex items-center gap-2">
                <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-3.5 py-2 rounded-lg border border-[#E7E8EA] disabled:opacity-40 hover:bg-[#F7F7F5] font-bold transition-all">السابق</button>
                <span className="font-bold text-[#111214] px-2">{page} / {totalPages}</span>
                <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)} className="px-3.5 py-2 rounded-lg border border-[#E7E8EA] disabled:opacity-40 hover:bg-[#F7F7F5] font-bold transition-all">التالي</button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
