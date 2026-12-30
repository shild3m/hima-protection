import Link from 'next/link'
import {
  FaExclamationTriangle,
  FaBoxes,
  FaFileInvoiceDollar,
  FaExchangeAlt,
  FaCalendarCheck,
  FaArrowLeft,
  FaCheckCircle,
} from 'react-icons/fa'
import type { DashboardKPIs } from '@/app/actions/dashboard'

interface DashboardAlertsProps {
  kpis: DashboardKPIs | null
  permissions: string[]
}

interface AlertItem {
  key: string
  count: number
  title: string
  desc: string
  href: string
  cta: string
  icon: React.ReactNode
  tone: 'red' | 'amber' | 'blue'
}

const TONES: Record<string, { wrap: string; icon: string; btn: string }> = {
  red: {
    wrap: 'bg-[#FEF2F2] border-[#FECACA]',
    icon: 'bg-[#FEE2E2] text-[#DC2626]',
    btn: 'text-[#DC2626] hover:text-[#A90F16]',
  },
  amber: {
    wrap: 'bg-[#FFFBEB] border-[#FDE68A]',
    icon: 'bg-[#FEF3C7] text-[#D97706]',
    btn: 'text-[#B45309] hover:text-[#92400E]',
  },
  blue: {
    wrap: 'bg-[#EFF6FF] border-[#BFDBFE]',
    icon: 'bg-[#DBEAFE] text-[#2563EB]',
    btn: 'text-[#2563EB] hover:text-[#1D4ED8]',
  },
}

export default function DashboardAlerts({ kpis, permissions }: DashboardAlertsProps) {
  if (!kpis) return null
  const can = (perm: string) => permissions.includes(perm)

  const alerts: AlertItem[] = []

  if (can('bookings:read') && (kpis.bookingsByStatus?.new || 0) > 0) {
    alerts.push({
      key: 'new-bookings',
      count: kpis.bookingsByStatus.new,
      title: 'حجوزات جديدة بانتظار المراجعة',
      desc: 'حجوزات وصلت ولم يتم التواصل معها بعد',
      href: '/admin/bookings?status=new',
      cta: 'مراجعة الحجوزات',
      icon: <FaCalendarCheck />,
      tone: 'red',
    })
  }

  if (can('bookings:read') && (kpis.lateBookings || 0) > 0) {
    alerts.push({
      key: 'late-bookings',
      count: kpis.lateBookings,
      title: 'حجوزات فائتة الموعد',
      desc: 'مرّ تاريخها ولم تُنجز أو تُلغَ بعد',
      href: '/admin/bookings',
      cta: 'معالجة الحجوزات',
      icon: <FaExclamationTriangle />,
      tone: 'red',
    })
  }

  if (can('materials:read') && kpis.lowStock > 0) {
    alerts.push({
      key: 'low-stock',
      count: kpis.lowStock,
      title: 'مواد وصلت للحد الأدنى',
      desc: 'أعد الطلب قبل توقف الخدمات',
      href: '/admin/materials',
      cta: 'فتح المخزون',
      icon: <FaBoxes />,
      tone: 'amber',
    })
  }

  if (can('invoices:read') && kpis.pendingPaymentsCount > 0) {
    alerts.push({
      key: 'pending-payments',
      count: kpis.pendingPaymentsCount,
      title: 'فواتير بمبالغ متبقية',
      desc: `إجمالي معلق ${kpis.pendingPayments.toLocaleString('en-GB')} ر.س`,
      href: '/admin/invoices',
      cta: 'فتح الفواتير',
      icon: <FaFileInvoiceDollar />,
      tone: 'blue',
    })
  }

  if (can('commissions:read') && kpis.pendingCommissions > 0) {
    alerts.push({
      key: 'pending-commissions',
      count: 1,
      title: 'عمولات معلقة للصرف',
      desc: `بقيمة ${kpis.pendingCommissions.toLocaleString('en-GB')} ر.س`,
      href: '/admin/commissions',
      cta: 'فتح العمولات',
      icon: <FaExchangeAlt />,
      tone: 'amber',
    })
  }

  if (alerts.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3.5">
        <span className="w-9 h-9 rounded-xl bg-[#D1FAE5] text-[#059669] flex items-center justify-center shrink-0">
          <FaCheckCircle />
        </span>
        <div>
          <p className="text-[#047857] text-sm font-black">كل شيء تحت السيطرة</p>
          <p className="text-[#059669] text-xs mt-0.5">لا توجد تنبيهات تحتاج إجراء الآن</p>
        </div>
      </div>
    )
  }

  return (
    <section aria-label="تنبيهات تحتاج إجراء">
      <div className="flex items-center gap-2 mb-3">
        <FaExclamationTriangle className="text-[#DC2626] text-sm" />
        <h2 className="text-[#111214] font-black text-base">يحتاج إجراء</h2>
        <span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#111214] text-white text-[11px] font-black">
          {alerts.length}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {alerts.map((alert) => {
          const tone = TONES[alert.tone]
          return (
            <Link
              key={alert.key}
              href={alert.href}
              className={`group rounded-2xl border p-4 transition-all hover:-translate-y-0.5 hover:shadow-md ${tone.wrap}`}
            >
              <div className="flex items-start gap-3">
                <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${tone.icon}`}>
                  {alert.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-[#111214] text-sm font-black leading-snug">{alert.title}</p>
                    {alert.count > 1 && (
                      <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-white/80 text-[#111214] text-[11px] font-black">
                        {alert.count}
                      </span>
                    )}
                  </div>
                  <p className="text-[#62666D] text-xs mt-1 truncate">{alert.desc}</p>
                  <span className={`inline-flex items-center gap-1 text-[11px] font-black mt-2.5 ${tone.btn}`}>
                    {alert.cta}
                    <FaArrowLeft className="text-[9px] transition-transform group-hover:-translate-x-0.5" />
                  </span>
                </div>
              </div>
            </Link>
          )
        })}
      </div>
    </section>
  )
}
