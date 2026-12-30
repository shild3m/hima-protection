'use client'

import Link from 'next/link'
import {
  FaCalendarPlus,
  FaUserPlus,
  FaFileInvoiceDollar,
} from 'react-icons/fa'

interface QuickAction {
  href: string
  label: string
  desc: string
  icon: React.ReactNode
  iconBg: string
  iconColor: string
  resource: string
  action: string
}

const ACTIONS: QuickAction[] = [
  { href: '/admin/bookings?create=true', label: 'حجز جديد', desc: 'سجّل حجز عميل', icon: <FaCalendarPlus />, iconBg: 'bg-[#10B981]/10', iconColor: 'text-[#059669]', resource: 'bookings', action: 'create' },
  { href: '/admin/customers?create=true', label: 'عميل جديد', desc: 'أضف عميلاً للفرع', icon: <FaUserPlus />, iconBg: 'bg-[#3B82F6]/10', iconColor: 'text-[#2563EB]', resource: 'customers', action: 'create' },
  { href: '/admin/invoices?create=true', label: 'فاتورة جديدة', desc: 'أنشئ فاتورة لخدمة', icon: <FaFileInvoiceDollar />, iconBg: 'bg-[#F59E0B]/10', iconColor: 'text-[#D97706]', resource: 'invoices', action: 'create' },
]

interface QuickActionsProps {
  permissions: string[]
}

export default function QuickActions({ permissions }: QuickActionsProps) {
  const visible = ACTIONS.filter(a =>
    permissions.includes(`${a.resource}:${a.action}`)
  )

  if (visible.length === 0) return null

  const columns =
    visible.length === 1 ? 'grid-cols-1 max-w-[260px]' :
    visible.length === 2 ? 'grid-cols-2 max-w-[520px]' :
    visible.length === 3 ? 'grid-cols-1 sm:grid-cols-3' :
    'grid-cols-2 sm:grid-cols-4'

  return (
    <nav aria-label="إجراءات سريعة">
      <div className="mb-4">
        <h2 className="text-lg font-black text-[#111214]">إجراءات سريعة</h2>
        <p className="text-[#62666D] text-xs mt-1">أكثر العمليات استخداماً بنقرة واحدة</p>
      </div>
      <div className={`grid ${columns} gap-3`} role="list">
        {visible.map(action => (
          <Link
            key={action.href}
            href={action.href}
            role="listitem"
            aria-label={action.label}
            className="card-light-hover p-4 flex items-center gap-3 hover:border-[#DC2626]/25"
          >
            <div className={`w-11 h-11 rounded-xl ${action.iconBg} flex items-center justify-center ${action.iconColor} text-lg shrink-0`} aria-hidden="true">
              {action.icon}
            </div>
            <div className="min-w-0">
              <span className="block text-sm font-black text-[#111214]">{action.label}</span>
              <span className="block text-[11px] text-[#62666D] truncate">{action.desc}</span>
            </div>
          </Link>
        ))}
      </div>
    </nav>
  )
}
