'use client'

import { useEffect, useState } from 'react'
import { FaCalendarAlt, FaTimes } from 'react-icons/fa'

type Calendar = 'gregory' | 'islamic'

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null
  const d = value instanceof Date ? value : new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

/** dd/mm/yyyy — same output as toLocaleDateString('en-GB') */
export function formatShort(d: Date): string {
  return new Intl.DateTimeFormat('en-GB').format(d)
}

/** dd/mm/yyyy, hh:mm */
export function formatShortTime(d: Date): string {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(d)
}

function formatLong(d: Date, cal: Calendar): string {
  const locale = cal === 'islamic'
    ? 'ar-SA-u-ca-islamic-umalqura-nu-latn'
    : 'ar-SA-u-ca-gregory-nu-latn'
  return new Intl.DateTimeFormat(locale, {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  }).format(d)
}

function formatNumeric(d: Date, cal: Calendar): string {
  const locale = cal === 'islamic'
    ? 'ar-SA-u-ca-islamic-umalqura-nu-latn'
    : 'ar-SA-u-ca-gregory-nu-latn'
  return new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(d)
}

function otherCal(cal: Calendar): Calendar {
  return cal === 'islamic' ? 'gregory' : 'islamic'
}

interface DateDisplayProps {
  date: string | Date | null | undefined
  className?: string
  showIcon?: boolean
  /** Append hh:mm after the date (for timestamps) */
  withTime?: boolean
}

/**
 * Any date, rendered inline. Click it to open a professional popup with:
 *  - Gregorian / Hijri toggle
 *  - the date in long + numeric form
 *  - today's date labelled "اليوم"
 */
export default function DateDisplay({ date, className = '', showIcon = false, withTime = false }: DateDisplayProps) {
  const [open, setOpen] = useState(false)
  const [cal, setCal] = useState<Calendar>('gregory')

  const d = toDate(date)
  if (!d) return null

  const today = new Date()

  const openPopup = () => { setCal('gregory'); setOpen(true) }

  return (
    <>
      <span
        role="button"
        tabIndex={0}
        onClick={openPopup}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPopup() } }}
        title="اضغط لعرض التاريخ بالتفصيل"
        className={`inline-flex items-center gap-1.5 cursor-pointer hover:text-[#C4121A] hover:underline underline-offset-2 transition-colors ${className}`}
      >
        {showIcon && <FaCalendarAlt className="text-[10px] opacity-70" />}
        {formatShort(d)}{withTime ? `, ${formatShortTime(d)}` : ''}
      </span>

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-[fade-in_.18s_ease]"
          onClick={() => setOpen(false)}
          role="presentation"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="عرض التاريخ"
            className="bg-white rounded-2xl w-full max-w-sm shadow-2xl overflow-hidden border border-[#E7E8EA]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[#ECEDEC]">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center shrink-0">
                  <FaCalendarAlt className="text-[#DC2626] text-sm" />
                </span>
                <div>
                  <h3 className="text-sm font-black text-[#111214] leading-tight">عرض التاريخ</h3>
                  <p className="text-[10px] text-[#9A9DA3] font-medium mt-0.5">ميلادي وهجري</p>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                aria-label="إغلاق"
                className="w-8 h-8 rounded-lg text-[#62666D] hover:text-[#111214] hover:bg-[#F7F7F5] flex items-center justify-center transition-all"
              >
                <FaTimes className="text-sm" />
              </button>
            </div>

            {/* Calendar toggle */}
            <div className="px-5 pt-4">
              <div className="flex bg-[#F7F7F5] border border-[#ECEDEC] rounded-xl p-1 gap-1">
                {(['gregory', 'islamic'] as Calendar[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCal(c)}
                    className={`flex-1 py-2 rounded-lg text-xs font-black transition-all ${
                      cal === c
                        ? 'bg-white text-[#111214] shadow-sm border border-[#E7E8EA]'
                        : 'text-[#9A9DA3] hover:text-[#62666D]'
                    }`}
                  >
                    {c === 'gregory' ? 'ميلادي' : 'هجري'}
                  </button>
                ))}
              </div>
            </div>

            {/* Selected date */}
            <div className="px-5 py-5 text-center">
              <p className="text-[11px] font-bold text-[#9A9DA3] mb-2">التاريخ المحدد</p>
              <p className="text-lg font-black text-[#111214] leading-snug">{formatLong(d, cal)}</p>
              <p className="text-sm font-bold text-[#C4121A] mt-1.5" dir="ltr">{formatNumeric(d, cal)}</p>
              <p className="text-[11px] text-[#9A9DA3] mt-2">
                {cal === 'islamic' ? 'ميلادي: ' : 'هجري: '}
                {formatLong(d, otherCal(cal))}
              </p>
            </div>

            {/* Today */}
            <div className="mx-5 mb-5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-black text-[#C4121A]">اليوم</p>
                  <p className="text-sm font-bold text-[#111214] mt-1">{formatLong(today, cal)}</p>
                </div>
                <p className="text-xs font-bold text-[#DC2626] whitespace-nowrap" dir="ltr">
                  {formatNumeric(today, cal)}
                </p>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 pb-5">
              <button
                onClick={() => setOpen(false)}
                className="w-full h-10 rounded-xl bg-[#111214] hover:bg-[#1A1C22] text-white text-sm font-bold transition-all"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
