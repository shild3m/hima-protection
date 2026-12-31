'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { FaCar, FaExclamationTriangle, FaUserClock, FaSync, FaArrowLeft } from 'react-icons/fa'
import { getWorkshopStatus } from '@/app/actions/workshop'

interface StatusData {
  inProgressNow: number
  occupiedNow: number
  capacity: number
  graceMinutes: number
  overdue: Array<{ id: string; customerName: string; expectedFinishLabel: string }>
  noShows: Array<{ id: string; customerName: string; minutesLate: number; appointmentLabel: string }>
}

export default function WorkshopStatusCard() {
  const [data, setData] = useState<StatusData | null>(null)
  const [pending, setPending] = useState(false)
  const started = useRef(false)

  const load = useCallback(async () => {
    setPending(true)
    try {
      const res = await getWorkshopStatus()
      if (res.success && res.data) setData(res.data)
    } catch {
      // silent: the card simply stays hidden
    } finally {
      setPending(false)
    }
  }, [])

  useEffect(() => {
    if (started.current) return
    started.current = true
    load()
  }, [load])

  if (!data) return null

  const used = Math.min(data.occupiedNow, data.capacity)
  const ratio = data.capacity > 0 ? used / data.capacity : 0
  const barColor = ratio >= 1 ? 'bg-[#DC2626]' : ratio >= 0.6 ? 'bg-[#F59E0B]' : 'bg-[#10B981]'
  const full = data.occupiedNow >= data.capacity

  return (
    <section className="card-light p-5" aria-label="حالة الورشة الآن">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <span className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${full ? 'bg-[#FEF2F2] text-[#DC2626]' : 'bg-[#ECFDF5] text-[#059669]'}`}>
            <FaCar />
          </span>
          <div>
            <h2 className="text-[#111214] font-black text-base flex items-center gap-2">
              الورشة الآن
              <span className={`inline-flex items-center justify-center rounded-full px-2.5 py-0.5 text-xs font-black ${full ? 'bg-[#FEF2F2] text-[#DC2626]' : 'bg-[#F7F7F5] text-[#111214]'}`}>
                {data.occupiedNow} / {data.capacity}
              </span>
            </h2>
            <p className="text-[#62666D] text-xs mt-0.5">
              {full
                ? 'الطاقة ممتلئة — أي سيارة إضافية تحتاج موافقتك'
                : `داخل الورشة ${data.inProgressNow} سيارة قيد التنفيذ · ${data.capacity - data.occupiedNow} مكان متاح`}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={load}
          aria-label="تحديث حالة الورشة"
          className="w-8 h-8 rounded-lg border border-[#E7E8EA] text-[#62666D] hover:text-[#111214] hover:bg-[#F7F7F5] transition-colors flex items-center justify-center"
        >
          <FaSync className={`text-xs ${pending ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* capacity bar */}
      <div className="h-2.5 rounded-full bg-[#F1F2F3] overflow-hidden mb-4" aria-hidden="true">
        <div className={`h-full rounded-full transition-all duration-700 ${barColor}`} style={{ width: `${Math.min(100, Math.round(ratio * 100))}%` }} />
      </div>

      {(data.overdue.length > 0 || data.noShows.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {data.overdue.length > 0 && (
            <div className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5">
              <div className="flex items-center gap-2 mb-2">
                <FaExclamationTriangle className="text-[#D97706] text-xs" />
                <h3 className="text-[#B45309] text-xs font-black">تجاوزت الوقت المتوقع</h3>
              </div>
              <ul className="space-y-1.5">
                {data.overdue.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#111214] font-bold truncate">{item.customerName}</span>
                    <span className="text-[#B45309] font-bold shrink-0">{item.expectedFinishLabel}</span>
                  </li>
                ))}
              </ul>
              <Link href="/admin/bookings" className="mt-2 inline-flex items-center gap-1 text-[11px] font-black text-[#B45309] hover:text-[#92400E]">
                متابعة الحجوزات <FaArrowLeft className="text-[9px]" />
              </Link>
            </div>
          )}

          {data.noShows.length > 0 && (
            <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-3.5">
              <div className="flex items-center gap-2 mb-2">
                <FaUserClock className="text-[#DC2626] text-xs" />
                <h3 className="text-[#B91C1C] text-xs font-black">تأخروا ولم يحضروا</h3>
              </div>
              <ul className="space-y-1.5">
                {data.noShows.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-[#111214] font-bold truncate">{item.customerName}</span>
                    <span className="text-[#DC2626] font-bold shrink-0">تأخر {item.minutesLate} دقيقة</span>
                  </li>
                ))}
              </ul>
              <p className="text-[#DC2626]/70 text-[10px] mt-2">تم تحرير أماكنهم تلقائياً بعد انتهاء المهلة ({data.graceMinutes} دقيقة)</p>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
