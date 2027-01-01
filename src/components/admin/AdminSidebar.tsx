'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState, useEffect } from 'react'
import Image from 'next/image'
import {
  FaCalendarCheck,
  FaWrench,
  FaUsers,
  FaFileInvoiceDollar,
  FaHandshake,
  FaChartBar,
  FaCog,
  FaSignOutAlt,
  FaBars,
  FaTimes,
  FaCar,
  FaClipboardList,
  FaWarehouse,
  FaMoneyBillWave,
  FaExchangeAlt,
  FaCubes,
  FaUserShield,
  FaBell,
  FaClipboardCheck,
  FaTag,
  FaReceipt,
  FaThumbtack,
  FaMapMarkerAlt,
  FaUser,
  FaEnvelope,
  FaBalanceScale,
} from 'react-icons/fa'
import { useAuth } from '@/components/AuthProvider'

interface NavItem {
  href: string
  label: string
  icon: React.ReactNode
  resource: string
  action: string
}

const NAV_ITEMS: NavItem[] = [
  { href: '/admin', label: 'لوحة التحكم', icon: <FaChartBar />, resource: 'dashboard', action: 'read' },
  { href: '/admin/bookings', label: 'الحجوزات', icon: <FaCalendarCheck />, resource: 'bookings', action: 'read' },
  { href: '/admin/services', label: 'الخدمات', icon: <FaWrench />, resource: 'services', action: 'read' },
  { href: '/admin/customers', label: 'العملاء', icon: <FaUsers />, resource: 'customers', action: 'read' },
  { href: '/admin/vehicles', label: 'السيارات', icon: <FaCar />, resource: 'vehicles', action: 'read' },
  { href: '/admin/invoices', label: 'الفواتير', icon: <FaFileInvoiceDollar />, resource: 'invoices', action: 'read' },
  { href: '/admin/payments', label: 'المدفوعات', icon: <FaMoneyBillWave />, resource: 'payments', action: 'read' },
  { href: '/admin/materials', label: 'المواد', icon: <FaCubes />, resource: 'materials', action: 'read' },
  { href: '/admin/expenses', label: 'المصروفات', icon: <FaReceipt />, resource: 'expenses', action: 'read' },
  { href: '/admin/accounting', label: 'المحاسبة', icon: <FaBalanceScale />, resource: 'accounting', action: 'read' },
  { href: '/admin/inventory', label: 'المخزون', icon: <FaWarehouse />, resource: 'inventory', action: 'read' },
  { href: '/admin/dealers', label: 'الوكلاء', icon: <FaHandshake />, resource: 'dealers', action: 'read' },
  { href: '/admin/referrals', label: 'الإحالات', icon: <FaHandshake />, resource: 'referrals', action: 'read' },
  { href: '/admin/commissions', label: 'القواعد والعمولات', icon: <FaExchangeAlt />, resource: 'commissions', action: 'read' },
  { href: '/admin/offers', label: 'العروض', icon: <FaTag />, resource: 'offers', action: 'read' },
  { href: '/admin/notifications', label: 'الإشعارات', icon: <FaBell />, resource: 'notifications', action: 'read' },
  { href: '/admin/users', label: 'المستخدمين', icon: <FaUsers />, resource: 'staff', action: 'read' },
  { href: '/admin/roles', label: 'الأدوار', icon: <FaUserShield />, resource: 'roles', action: 'manage' },
  { href: '/admin/audit-logs', label: 'سجل التدقيق', icon: <FaClipboardCheck />, resource: 'audit_logs', action: 'read' },
  { href: '/admin/reports', label: 'التقارير', icon: <FaClipboardList />, resource: 'reports', action: 'read' },
  { href: '/admin/settings', label: 'الإعدادات', icon: <FaCog />, resource: 'settings', action: 'read' },
]

interface AdminSidebarProps {
  userName: string
  email: string
  roleName: string
  branchName: string
  permissions: string[]
}

interface SidebarContentProps {
  filteredNav: NavItem[]
  pathname: string
  userName: string
  email: string
  roleName: string
  branchName: string
  pinned: boolean
  onTogglePin: () => void
  onNavigate: () => void
  onSignOut: () => void
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2)
  return (parts[0][0] || '') + (parts[1][0] || '')
}

function SidebarContent({ filteredNav, pathname, userName, email, roleName, branchName, pinned, onTogglePin, onNavigate, onSignOut }: SidebarContentProps) {
  return (
    <div className="flex flex-col h-full bg-gradient-to-b from-[#141518] to-[#0D0E10]">
      {/* Brand */}
      <div className="shrink-0 border-b border-white/[0.06] px-4 py-4">
        <Link href="/admin" onClick={onNavigate} className="flex items-center gap-3 min-w-0 group" title="لوحة التحكم">
          <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center overflow-hidden p-1 shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.35)] transition-transform duration-200 group-hover:scale-105">
            <Image src="/hima-logo.png" alt="لوحة التحكم" width={32} height={32} className="w-full h-full object-contain" />
          </div>
          <div className="min-w-0">
            <h1 className="text-white font-black text-sm truncate">لوحة التحكم</h1>
            <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-bold text-[#FCA5A5] bg-[#C4121A]/15 border border-[#C4121A]/25 rounded-full px-2 py-0.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#EF4444]" />
              {roleName}
            </span>
          </div>
        </Link>
      </div>

      {/* Pin tab: fully inside the bar, under the header, above "لوحة التحكم" */}
      <div className="shrink-0 flex justify-end px-2.5 pt-1.5">
        <button
          onClick={onTogglePin}
          aria-label={pinned ? 'إلغاء تثبيت الشريط' : 'تثبيت الشريط'}
          title={pinned ? 'إلغاء التثبيت: يختفي الشريط ويظهر عند قرب المؤشر من الحافة' : 'تثبيت الشريط: يبقى ظاهراً دائماً'}
          className={`p-1.5 rounded-md flex items-center justify-center transition-all duration-200 hover:scale-110 ${
            pinned
              ? 'text-[#C4121A] hover:text-[#EF4444]'
              : 'text-[#6B6B80] hover:text-white'
          }`}
        >
          <FaThumbtack className={`text-xs transition-transform duration-200 ${pinned ? '' : 'rotate-45 opacity-70'}`} />
        </button>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-3 pt-0.5 pb-3 sidebar-scroll" aria-label="التنقل الرئيسي">
        <ul className="space-y-1">
          {filteredNav.map((item) => {
            const isActive = pathname === item.href || (item.href !== '/admin' && pathname.startsWith(item.href))
            return (
              <li key={item.href} className="relative group">
                <Link
                  href={item.href}
                  scroll={false}
                  onClick={onNavigate}
                  className={`relative flex items-center gap-3 rounded-xl px-3 py-3 transition-all duration-200 outline-none ${
                    isActive
                      ? 'bg-white/[0.07] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]'
                      : 'text-[#9CA3AF] hover:bg-white/[0.05] hover:text-white focus-visible:bg-white/[0.05]'
                  }`}
                >
                  {/* Active indicator */}
                  {isActive && (
                    <span className="absolute -right-[13px] top-1/2 -translate-y-1/2 w-1 h-6 rounded-full bg-[#C4121A] shadow-[0_0_10px_rgba(196,18,26,0.7)]" />
                  )}

                  <span
                    className={`w-9 h-9 rounded-lg flex items-center justify-center text-sm shrink-0 transition-all duration-200 ${
                      isActive
                        ? 'bg-[#C4121A] text-white shadow-[0_6px_16px_rgba(196,18,26,0.35)]'
                        : 'bg-white/[0.05] text-[#8B8F98] group-hover:bg-white/[0.09] group-hover:text-white'
                    }`}
                  >
                    {item.icon}
                  </span>
                  <span className="text-sm font-bold truncate">{item.label}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      {/* User */}
      <div className="shrink-0 border-t border-white/[0.06] px-3 py-3 bg-black/20">
        <div className="flex items-center gap-3 px-2 py-2">
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#C4121A] to-[#8B0D21] text-white flex items-center justify-center text-[11px] font-black shrink-0 ring-2 ring-white/10">
            {initials(userName)}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <span className="inline-flex items-center gap-1 max-w-full text-[10px] font-bold text-[#FCA5A5] bg-[#C4121A]/15 border border-[#C4121A]/25 rounded-full px-2 py-0.5">
              <FaMapMarkerAlt className="text-[9px] shrink-0" />
              <span className="truncate">{branchName}</span>
            </span>
            <p className="flex items-center gap-1.5 text-white text-xs font-bold min-w-0">
              <FaUser className="text-[10px] text-[#A0A0B8] shrink-0" />
              <span className="truncate">{userName}</span>
            </p>
            {roleName && roleName !== userName && (
              <p className="flex items-center gap-1.5 text-[#A0A0B8] text-[11px] font-semibold min-w-0">
                <FaUserShield className="text-[11px] text-[#A0A0B8] shrink-0" />
                <span className="truncate">{roleName}</span>
              </p>
            )}
            <p className="flex items-center gap-1.5 text-[#6B6B80] text-[11px] min-w-0">
              <FaEnvelope className="text-[11px] shrink-0" />
              <span dir="ltr" className="truncate">{email}</span>
            </p>
          </div>
        </div>
        <button
          onClick={onSignOut}
          className="mt-1 w-full flex items-center gap-3 rounded-xl text-sm font-bold text-[#9CA3AF] hover:text-[#F87171] hover:bg-[#DC2626]/10 border border-transparent hover:border-[#DC2626]/20 transition-all duration-200 px-3 py-3"
        >
          <span className="w-9 h-9 rounded-lg bg-white/[0.05] flex items-center justify-center text-sm shrink-0">
            <FaSignOutAlt />
          </span>
          <span>تسجيل الخروج</span>
        </button>
      </div>
    </div>
  )
}

export default function AdminSidebar({ userName, email, roleName, branchName, permissions }: AdminSidebarProps) {
  const pathname = usePathname()
  const { signOut } = useAuth()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [pinned, setPinned] = useState(true)
  const [peek, setPeek] = useState(false)

  useEffect(() => {
    try {
      setPinned(window.localStorage.getItem('admin_sidebar_pinned') !== '0')
    } catch { /* ignore */ }
  }, [])

  // Unpinned: the sidebar slides out and the main content takes its place.
  useEffect(() => {
    document.body.classList.toggle('sidebar-unpinned', !pinned)
    return () => { document.body.classList.remove('sidebar-unpinned') }
  }, [pinned])

  const togglePin = () => {
    setPinned((p) => {
      const next = !p
      try { window.localStorage.setItem('admin_sidebar_pinned', next ? '1' : '0') } catch { /* ignore */ }
      if (!next) setPeek(false)
      return next
    })
  }

  const filteredNav = NAV_ITEMS.filter(item =>
    permissions.includes(`${item.resource}:${item.action}`) ||
    item.resource === 'dashboard'
  )

  const closeMobile = () => setMobileOpen(false)
  const hidePeek = () => { if (!pinned) setPeek(false) }
  const visible = pinned || peek

  return (
    <>
      <button
        onClick={() => setMobileOpen(true)}
        className="admin-print-hide fixed top-4 left-4 z-50 lg:hidden w-11 h-11 rounded-xl bg-[#111214] border border-white/[0.08] flex items-center justify-center text-white shadow-lg active:scale-95 transition-transform"
        aria-label="فتح القائمة"
      >
        <FaBars className="text-sm" />
      </button>

      {/* Edge trigger: hover near the right edge to reveal the unpinned sidebar */}
      {!pinned && (
        <div
          className="hidden lg:block fixed top-0 right-0 w-3 h-screen z-30"
          onMouseEnter={() => setPeek(true)}
          aria-hidden="true"
        />
      )}

      <aside
        onMouseLeave={hidePeek}
        className={`hidden lg:flex fixed top-0 right-0 h-screen w-64 z-40 flex-col border-l border-white/[0.06] transition-all duration-300 ease-out ${
          visible
            ? 'translate-x-0 shadow-[0_0_40px_rgba(0,0,0,0.45)]'
            : 'translate-x-full shadow-none'
        }`}
      >
        <SidebarContent
          filteredNav={filteredNav}
          pathname={pathname}
          userName={userName}
          email={email}
          roleName={roleName}
          branchName={branchName}
          pinned={pinned}
          onTogglePin={togglePin}
          onNavigate={hidePeek}
          onSignOut={signOut}
        />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-[fade-in_.2s_ease]" onClick={closeMobile} />
          <aside className="absolute top-0 right-0 h-screen w-[280px] max-w-[85vw] border-l border-white/[0.06] shadow-2xl">
            <button
              onClick={closeMobile}
              className="absolute top-4 left-4 z-10 w-10 h-10 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] flex items-center justify-center text-white transition-colors"
              aria-label="إغلاق القائمة"
            >
              <FaTimes className="text-sm" />
            </button>
            <SidebarContent
              filteredNav={filteredNav}
              pathname={pathname}
              userName={userName}
              email={email}
              roleName={roleName}
              branchName={branchName}
              pinned
              onTogglePin={() => {}}
              onNavigate={closeMobile}
              onSignOut={signOut}
            />
          </aside>
        </div>
      )}
    </>
  )
}
