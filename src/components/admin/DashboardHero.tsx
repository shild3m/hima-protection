import Link from 'next/link'
import { FaCalendarPlus, FaArrowLeft, FaMapMarkerAlt, FaCalendarDay } from 'react-icons/fa'
import type { DashboardKPIs } from '@/app/actions/dashboard'

interface DashboardHeroProps {
  userName: string
  roleDisplayName: string
  branchName: string
  kpis: DashboardKPIs | null
  canCreateBooking: boolean
  canViewBookings: boolean
}

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'صباح الخير'
  if (hour < 18) return 'مساء الخير'
  return 'مساء النور'
}

function gregorianDate(): string {
  try {
    return new Intl.DateTimeFormat('ar-EG', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date())
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}

function hijriDate(): string {
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date())
  } catch {
    return ''
  }
}

function MiniStat({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="rounded-xl bg-white/[0.06] border border-white/[0.08] px-3.5 py-2.5 min-w-[104px]">
      <p className="text-white text-lg font-black leading-none">{value}</p>
      <p className="text-white/50 text-[11px] font-semibold mt-1.5">{label}</p>
    </div>
  )
}

export default function DashboardHero({
  userName,
  roleDisplayName,
  branchName,
  kpis,
  canCreateBooking,
  canViewBookings,
}: DashboardHeroProps) {
  const hijri = hijriDate()

  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-[#1A1B1F] via-[#141518] to-[#0D0E10] border border-white/[0.06] p-5 sm:p-7">
      {/* brand glow */}
      <div className="pointer-events-none absolute -top-24 -left-16 w-72 h-72 rounded-full bg-[#C4121A]/20 blur-[90px]" />
      <div className="pointer-events-none absolute bottom-0 right-0 w-64 h-40 rounded-full bg-[#C4121A]/10 blur-[70px]" />
      <div className="absolute top-0 right-0 left-0 h-[3px] bg-gradient-to-l from-[#C4121A] via-[#C4121A] to-transparent" />

      <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        {/* Identity */}
        <div className="min-w-0">
          <p className="text-[#FCA5A5] text-xs font-bold mb-1.5">{greeting()}</p>
          <h1 className="text-white text-2xl sm:text-3xl font-black leading-tight truncate">
            {userName}
          </h1>
          <p className="text-white/45 text-xs font-semibold mt-1.5">{roleDisplayName}</p>

          <div className="flex flex-wrap items-center gap-2 mt-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/[0.08] px-3 py-1.5 text-[11px] font-bold text-white/80">
              <FaCalendarDay className="text-[#C4121A] text-[10px]" />
              {gregorianDate()}
            </span>
            {hijri && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.06] border border-white/[0.08] px-3 py-1.5 text-[11px] font-bold text-white/80">
                {hijri}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C4121A]/15 border border-[#C4121A]/30 px-3 py-1.5 text-[11px] font-bold text-[#FCA5A5]">
              <FaMapMarkerAlt className="text-[10px]" />
              {branchName}
            </span>
          </div>
        </div>

        {/* Stats + CTA */}
        <div className="flex flex-col gap-4 lg:items-end">
          <div className="flex flex-wrap gap-2.5">
            <MiniStat value={kpis?.bookingsToday ?? 0} label="حجوزات اليوم" />
            <MiniStat value={kpis?.carsInService ?? 0} label="قيد الخدمة" />
            <MiniStat value={kpis?.completedServices ?? 0} label="مكتملة اليوم" />
            <MiniStat value={kpis?.newCustomers ?? 0} label="عملاء جدد" />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {canCreateBooking && (
              <Link
                href="/admin/bookings?create=true"
                className="inline-flex items-center gap-2 rounded-xl bg-[#C4121A] hover:bg-[#A90F16] text-white text-sm font-bold px-5 py-3 transition-colors shadow-lg shadow-[#C4121A]/25"
              >
                <FaCalendarPlus className="text-sm" />
                حجز جديد
              </Link>
            )}
            {canViewBookings && (
              <Link
                href="/admin/bookings"
                className="inline-flex items-center gap-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-white text-sm font-bold px-5 py-3 transition-colors"
              >
                عرض الحجوزات
                <FaArrowLeft className="text-xs" />
              </Link>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
