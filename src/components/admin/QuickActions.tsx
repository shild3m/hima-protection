'use client'

import Link from 'next/link'
import {
  FaCalendarPlus,
  FaUserPlus,
  FaFileInvoiceDollar,
  FaMoneyCheckAlt,
  FaReceipt,
  FaBoxes,
} from 'react-icons/fa'

interface QuickAction {
  href: string
  label: string
  icon: React.ReactNode
  resource: string
  action: string
}

const ACTIONS: QuickAction[] = [
  { href: '/admin/bookings?create=true', label: 'حجز جديد', icon: <FaCalendarPlus />, resource: 'bookings', action: 'create' },
  { href: '/admin/customers?create=true', label: 'عميل جديد', icon: <FaUserPlus />, resource: 'customers', action: 'create' },
  { href: '/admin/invoices?create=true', label: 'فاتورة جديدة', icon: <FaFileInvoiceDollar />, resource: 'invoices', action: 'create' },
  { href: '/admin/payments?create=true', label: 'تسجيل دفعة', icon: <FaMoneyCheckAlt />, resource: 'payments', action: 'create' },
  { href: '/admin/expenses?create=true', label: 'مصروف جديد', icon: <FaReceipt />, resource: 'expenses', action: 'create' },
  { href: '/admin/inventory', label: 'المخزون', icon: <FaBoxes />, resource: 'inventory', action: 'read' },
]

interface QuickActionsProps {
  permissions: string[]
}

export default function QuickActions({ permissions }: QuickActionsProps) {
  const visible = ACTIONS.filter(a => permissions.includes(`${a.resource}:${a.action}`))

  if (visible.length === 0) return null

  return (
    <nav aria-label="إجراءات سريعة" className="flex flex-wrap items-center gap-2">
      <span className="text-[#62666D] text-xs font-bold ml-1">إجراءات سريعة</span>
      {visible.map(action => (
        <Link
          key={action.href}
          href={action.href}
          aria-label={action.label}
          className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-white border border-[#E7E8EA] hover:border-[#DC2626]/40 hover:bg-[#FEF2F2] text-[#111214] hover:text-[#DC2626] text-xs font-bold transition-all"
        >
          <span className="text-sm" aria-hidden="true">{action.icon}</span>
          {action.label}
        </Link>
      ))}
    </nav>
  )
}
