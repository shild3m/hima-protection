import Link from 'next/link'
import type { ReactNode } from 'react'
import { FaMoneyBillWave, FaFileInvoiceDollar, FaExchangeAlt, FaArrowLeft } from 'react-icons/fa'
import type { DashboardKPIs } from '@/app/actions/dashboard'

interface DashboardFinanceProps {
  kpis: DashboardKPIs | null
  permissions: string[]
}

export default function DashboardFinance({ kpis, permissions }: DashboardFinanceProps) {
  if (!kpis) return null
  const can = (perm: string) => permissions.includes(perm)
  const money = (n: number) => `${n.toLocaleString('en-GB')} ر.س`

  const lastMonth = kpis.revenueLastMonth || 0
  const change = lastMonth > 0 ? Math.round(((kpis.revenue - lastMonth) / lastMonth) * 100) : null

  const items: Array<{ key: string; label: string; value: string; sub: ReactNode; href: string; icon: ReactNode; tone: string }> = []

  if (can('invoices:read')) {
    items.push({
      key: 'revenue',
      label: 'إيرادات الشهر',
      value: money(kpis.revenue),
      sub: change === null
        ? 'المبالغ المحصّلة هذا الشهر'
        : (
          <span className="inline-flex items-center gap-1">
            <span className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-black ${change >= 0 ? 'bg-[#ECFDF5] text-[#059669]' : 'bg-[#FEF2F2] text-[#DC2626]'}`}>
              {change >= 0 ? '▲' : '▼'} {Math.abs(change)}%
            </span>
            عن الشهر الماضي
          </span>
        ),
      href: '/admin/invoices',
      icon: <FaMoneyBillWave />,
      tone: 'bg-[#ECFDF5] text-[#059669]',
    })
    items.push({
      key: 'pending',
      label: 'مدفوعات معلقة',
      value: money(kpis.pendingPayments),
      sub: `${kpis.pendingPaymentsCount} فاتورة بمبلغ متبقٍ`,
      href: '/admin/invoices',
      icon: <FaFileInvoiceDollar />,
      tone: 'bg-[#FEF2F2] text-[#DC2626]',
    })
  }

  if (can('commissions:read')) {
    items.push({
      key: 'commissions',
      label: 'عمولات معلقة',
      value: money(kpis.pendingCommissions),
      sub: 'جاهزة للمراجعة والصرف',
      href: '/admin/commissions',
      icon: <FaExchangeAlt />,
      tone: 'bg-[#FFFBEB] text-[#D97706]',
    })
  }
  if (items.length === 0) return null

  return (
    <section aria-label="الملخص المالي">
      <div className="mb-3">
        <h2 className="text-[#111214] font-black text-base">الملخص المالي</h2>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {items.map((item) => (
          <Link
            key={item.key}
            href={item.href}
            className="card-light-hover p-4 flex items-center gap-3 hover:border-[#DC2626]/25"
          >
            <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${item.tone}`} aria-hidden="true">
              {item.icon}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[#62666D] text-[11px] font-bold">{item.label}</p>
              <p className="text-[#111214] text-lg font-black leading-tight truncate">{item.value}</p>
              <p className="text-[#9CA3AF] text-[10px] truncate">{item.sub}</p>
            </div>
            <FaArrowLeft className="text-[#D4D6DA] text-[10px] shrink-0" />
          </Link>
        ))}
      </div>
    </section>
  )
}
