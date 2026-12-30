'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import {
  FaCalendarCheck,
  FaClock,
  FaCar,
  FaPhoneAlt,
  FaWhatsapp,
  FaArrowLeft,
  FaPlus,
  FaSync,
  FaInbox,
  FaExclamationTriangle,
} from 'react-icons/fa'
import { getDashboardBookings, type DashboardBookingItem } from '@/app/actions/dashboard'

const STATUS_META: Record<string, { label: string; cls: string }> = {
  new: { label: 'جديد', cls: 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]' },
  contacted: { label: 'تم التواصل', cls: 'bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]' },
  in_progress: { label: 'قيد التنفيذ', cls: 'bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE]' },
}

function formatTime(time: string | null): string {
  if (!time) return ''
  const [hRaw, m] = time.split(':')
  const h = Number(hRaw)
  if (Number.isNaN(h)) return ''
  const suffix = h >= 12 ? 'م' : 'ص'
  const hour12 = h % 12 === 0 ? 12 : h % 12
  return `${hour12}:${m} ${suffix}`
}

function formatDate(date: string | null): string {
  if (!date) return ''
  try {
    return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short' }).format(new Date(date))
  } catch {
    return date
  }
}

function BookingRow({ booking }: { booking: DashboardBookingItem }) {
  const status = STATUS_META[booking.status] || { label: booking.status, cls: 'bg-[#F7F7F5] text-[#62666D] border-[#E7E8EA]' }
  const waNumber = (booking.customer_phone || '').replace(/[^0-9]/g, '')
  const waHref = waNumber ? `https://wa.me/${waNumber.startsWith('966') ? waNumber : '966' + waNumber.replace(/^0/, '')}` : null

  return (
    <li className="flex items-center gap-3 p-3 rounded-xl border border-[#F0F0EE] hover:border-[#E7E8EA] hover:bg-[#FCFCFB] transition-colors">
      <div className="w-11 h-11 rounded-xl bg-[#F7F7F5] border border-[#E7E8EA] flex flex-col items-center justify-center shrink-0">
        {booking.preferred_time ? (
          <span className="text-[11px] font-black text-[#111214] leading-none">{formatTime(booking.preferred_time)}</span>
        ) : (
          <FaClock className="text-[#9CA3AF] text-sm" />
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-[#111214] text-sm font-black truncate">{booking.customer_name}</p>
          <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold ${status.cls}`}>
            {status.label}
          </span>
        </div>
        <p className="text-[#62666D] text-[11px] font-semibold truncate mt-0.5">
          {booking.service_name}
          {booking.vehicle_label ? ` · ${booking.vehicle_label}` : ''}
        </p>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {booking.customer_phone && (
          <a
            href={`tel:${booking.customer_phone}`}
            title="اتصال بالعميل"
            aria-label={`اتصال بـ ${booking.customer_name}`}
            className="w-9 h-9 rounded-lg bg-[#ECFDF5] text-[#059669] hover:bg-[#059669] hover:text-white transition-colors flex items-center justify-center"
          >
            <FaPhoneAlt className="text-xs" />
          </a>
        )}
        {waHref && (
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            title="واتساب"
            aria-label={`واتساب ${booking.customer_name}`}
            className="w-9 h-9 rounded-lg bg-[#F0FDF4] text-[#16A34A] hover:bg-[#16A34A] hover:text-white transition-colors flex items-center justify-center"
          >
            <FaWhatsapp className="text-sm" />
          </a>
        )}
      </div>
    </li>
  )
}

interface TodayBookingsProps {
  canCreate: boolean
  canView: boolean
  initialData?: { today: DashboardBookingItem[]; upcoming: DashboardBookingItem[]; late: DashboardBookingItem[] }
}

export default function TodayBookings({ canCreate, canView, initialData }: TodayBookingsProps) {
  const [data, setData] = useState<{ today: DashboardBookingItem[]; upcoming: DashboardBookingItem[]; late: DashboardBookingItem[] } | null>(initialData ?? null)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const skipInitialLoad = useRef(initialData !== undefined)

  const load = useCallback(async () => {
    setPending(true)
    setError('')
    try {
      const res = await Promise.race([
        getDashboardBookings(),
        new Promise<{ success: false; error: string }>((resolve) =>
          setTimeout(() => resolve({ success: false, error: 'انتهت مهلة تحميل حجوزات اليوم' }), 8000),
        ),
      ])
      if (res.success && res.data) setData(res.data)
      else setError(res.error || 'تعذر جلب حجوزات اليوم')
    } catch {
      setError('تعذر جلب حجوزات اليوم، أعد المحاولة')
    } finally {
      setPending(false)
    }
  }, [])

  useEffect(() => {
    if (skipInitialLoad.current) {
      skipInitialLoad.current = false
      return
    }
    load()
  }, [load])

  // Keep the queue fresh while the tab is visible (every minute).
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load()
    }, 60000)
    return () => clearInterval(timer)
  }, [load])

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* Today */}
      <section className="card-light p-5 lg:col-span-2" aria-label="حجوزات اليوم">
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-[#111214] font-black text-base flex items-center gap-2">
              <FaCalendarCheck className="text-[#DC2626] text-sm" />
              حجوزات اليوم
              {data && (
                <span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-[#FEF2F2] text-[#DC2626] text-[11px] font-black">
                  {data.today.length}
                </span>
              )}
            </h2>
            <p className="text-[#62666D] text-xs mt-1">الحجوزات المجدولة لليوم والسيارات قيد الخدمة</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={load}
              className="w-8 h-8 rounded-lg border border-[#E7E8EA] text-[#62666D] hover:text-[#111214] hover:bg-[#F7F7F5] transition-colors flex items-center justify-center"
              aria-label="تحديث حجوزات اليوم"
              title="تحديث"
            >
              <FaSync className={`text-xs ${pending ? 'animate-spin' : ''}`} />
            </button>
            {canCreate && (
              <Link
                href="/admin/bookings?create=true"
                className="h-8 px-3 rounded-lg bg-[#111214] hover:bg-[#DC2626] text-white text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors"
              >
                <FaPlus className="text-[10px]" />
                حجز
              </Link>
            )}
          </div>
        </div>

        {error ? (
          <div className="text-center py-8">
            <p className="text-[#DC2626] text-xs font-bold mb-2">{error}</p>
            <button onClick={load} className="text-[#DC2626] text-xs font-bold inline-flex items-center gap-1">
              <FaSync className="text-[10px]" /> إعادة المحاولة
            </button>
          </div>
        ) : !data ? (
          <div className="space-y-2.5" role="status" aria-label="جاري التحميل">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-[68px] rounded-xl bg-[#F7F7F5] animate-pulse" />
            ))}
          </div>
        ) : data.today.length === 0 ? (
          <div className="text-center py-10">
            <div className="w-14 h-14 rounded-2xl bg-[#F7F7F5] border border-[#E7E8EA] flex items-center justify-center mx-auto mb-3">
              <FaInbox className="text-[#D4D6DA] text-xl" />
            </div>
            <p className="text-[#111214] text-sm font-bold">لا توجد حجوزات لليوم</p>
            <p className="text-[#62666D] text-xs mt-1">يوم هادئ حتى الآن، أضف حجزاً جديداً أو انتظر الحجوزات القادمة</p>
          </div>
        ) : (
          <ul className="space-y-2" role="list">
            {data.today.map((booking) => (
              <BookingRow key={booking.id} booking={booking} />
            ))}
          </ul>
        )}

        {canView && data && data.today.length > 0 && (
          <Link
            href="/admin/bookings"
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold text-[#DC2626] hover:text-[#A90F16] transition-colors"
          >
            عرض كل الحجوزات
            <FaArrowLeft className="text-[10px]" />
          </Link>
        )}

        {/* Missed appointments */}
        {data && data.late && data.late.length > 0 && (
          <div className="mt-5 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4">
            <div className="flex items-center gap-2 mb-3">
              <span className="w-8 h-8 rounded-lg bg-[#FEE2E2] text-[#DC2626] flex items-center justify-center shrink-0">
                <FaExclamationTriangle className="text-xs" />
              </span>
              <div>
                <h3 className="text-[#B91C1C] text-sm font-black">فائتة الموعد ({data.late.length})</h3>
                <p className="text-[#DC2626]/80 text-[11px]">مرّ تاريخها ولم تُنجز أو تُلغَ بعد</p>
              </div>
            </div>
            <ul className="space-y-2" role="list">
              {data.late.map((booking) => (
                <li key={booking.id} className="flex items-center gap-3 p-3 rounded-xl bg-white border border-[#FECACA]">
                  <div className="w-11 h-11 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex flex-col items-center justify-center shrink-0">
                    <span className="text-[10px] font-bold text-[#DC2626] leading-none">
                      {formatDate(booking.preferred_date)}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[#111214] text-sm font-black truncate">{booking.customer_name}</p>
                    <p className="text-[#62666D] text-[11px] truncate">
                      {booking.service_name}
                      {booking.vehicle_label ? ` · ${booking.vehicle_label}` : ''}
                    </p>
                  </div>
                  <span className="inline-flex items-center rounded-full bg-[#FEF2F2] border border-[#FECACA] px-2 py-0.5 text-[10px] font-black text-[#DC2626] shrink-0">
                    {STATUS_META[booking.status]?.label || booking.status}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Upcoming */}
      <section className="card-light p-5" aria-label="الحجوزات القادمة">
        <div className="mb-4">
          <h2 className="text-[#111214] font-black text-base flex items-center gap-2">
            <FaCar className="text-[#2563EB] text-sm" />
            القادمة
          </h2>
          <p className="text-[#62666D] text-xs mt-1">أقرب المواعيد خلال الأيام القادمة</p>
        </div>

        {!data ? (
          <div className="space-y-2.5" role="status" aria-label="جاري التحميل">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-[52px] rounded-xl bg-[#F7F7F5] animate-pulse" />
            ))}
          </div>
        ) : data.upcoming.length === 0 ? (
          <div className="text-center py-8">
            <p className="text-[#62666D] text-xs">لا توجد حجوزات قادمة مجدولة</p>
          </div>
        ) : (
          <ul className="space-y-2" role="list">
            {data.upcoming.map((booking) => (
              <li key={booking.id} className="flex items-center gap-3 p-3 rounded-xl bg-[#FBFBFA] border border-[#F0F0EE]">
                <div className="w-11 h-11 rounded-xl bg-white border border-[#E7E8EA] flex flex-col items-center justify-center shrink-0">
                  <span className="text-[10px] font-bold text-[#62666D] leading-none">
                    {formatDate(booking.preferred_date)}
                  </span>
                  {booking.preferred_time && (
                    <span className="text-[10px] font-black text-[#111214] leading-none mt-1">
                      {formatTime(booking.preferred_time)}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[#111214] text-xs font-black truncate">{booking.customer_name}</p>
                  <p className="text-[#62666D] text-[11px] truncate">{booking.service_name}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
