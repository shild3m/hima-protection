'use client'

import { useEffect, useRef, useState } from 'react'
import { FaCalendarAlt, FaChevronDown, FaChevronLeft, FaChevronRight } from 'react-icons/fa'

const ARABIC_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
const HIJRI_MONTHS = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الثاني', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة']
const WEEKDAY_HEADERS = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت']

const hijriIntl = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { year: 'numeric', month: 'numeric', day: 'numeric' })

function toHijri(iso: string): { y: number; m: number; d: number } | null {
  if (!iso) return null
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return null
  const parts = hijriIntl.formatToParts(new Date(y, m - 1, d))
  const num = (t: string) => Number(parts.find(p => p.type === t)?.value || 0)
  return { y: num('year'), m: num('month'), d: num('day') }
}

function toDisplay(iso: string, mode: 'miladi' | 'hijri'): string {
  if (!iso) return ''
  if (mode === 'hijri') {
    const h = toHijri(iso)
    if (h) return `${h.d}/${h.m}/${h.y} هـ`
  }
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

function todayIso(): string {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

interface DatePickerProps {
  value: string
  onChange: (iso: string) => void
  label?: string
  placeholder?: string
  required?: boolean
  error?: string
  minDate?: string | null
  maxDate?: string | null
  /** Anchor the panel to the left on narrow layouts */
  className?: string
}

/**
 * Professional date picker: button + dropdown calendar with a
 * Miladi / Hijri toggle — same design as the warranty calendar.
 * Value is always an ISO date (yyyy-mm-dd).
 */
export default function DatePicker({
  value,
  onChange,
  label,
  placeholder = 'اضغط لاختيار التاريخ',
  required = false,
  error,
  minDate,
  maxDate,
  className = '',
}: DatePickerProps) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'miladi' | 'hijri'>('miladi')
  const [year, setYear] = useState(() => Number((value || todayIso()).slice(0, 4)))
  const [month, setMonth] = useState(() => Number((value || todayIso()).slice(5, 7)) - 1)
  const wrapRef = useRef<HTMLDivElement>(null)

  // close when clicking outside
  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  // follow the value when it changes externally
  useEffect(() => {
    if (value) {
      setYear(Number(value.slice(0, 4)))
      setMonth(Number(value.slice(5, 7)) - 1)
    }
  }, [value])

  const openCalendar = () => {
    let base = value || todayIso()
    if (minDate && base < minDate) base = minDate
    if (maxDate && base > maxDate) base = maxDate
    setYear(Number(base.slice(0, 4)))
    setMonth(Number(base.slice(5, 7)) - 1)
    setOpen(o => !o)
  }

  const monthIsAllowed = (target: Date) => {
    const targetKey = target.getFullYear() * 12 + target.getMonth()
    if (minDate) {
      const min = new Date(`${minDate.slice(0, 7)}-01T00:00:00`)
      if (targetKey < min.getFullYear() * 12 + min.getMonth()) return false
    }
    if (maxDate) {
      const max = new Date(`${maxDate.slice(0, 7)}-01T00:00:00`)
      if (targetKey > max.getFullYear() * 12 + max.getMonth()) return false
    }
    return true
  }

  const move = (delta: number) => {
    const d = new Date(year, month + delta, 1)
    if (!monthIsAllowed(d)) return
    setYear(d.getFullYear())
    setMonth(d.getMonth())
  }

  const days: (string | null)[] = (() => {
    const first = new Date(year, month, 1)
    const offset = first.getDay()
    const total = new Date(year, month + 1, 0).getDate()
    const cells: (string | null)[] = []
    for (let i = 0; i < offset; i++) cells.push(null)
    for (let d = 1; d <= total; d++) {
      cells.push(`${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`)
    }
    return cells
  })()

  const firstIso = days.find(Boolean) || ''
  const today = todayIso()

  const headerLabel = mode === 'hijri'
    ? (() => {
        const h = toHijri(firstIso)
        return h ? `${HIJRI_MONTHS[h.m - 1]} ${h.y} هـ` : `${ARABIC_MONTHS[month]} ${year}`
      })()
    : `${ARABIC_MONTHS[month]} ${year}`

  return (
    <div className={`relative ${className}`} ref={wrapRef}>
      {label && (
        <label className="text-xs font-bold text-[#62666D] mb-1 block">
          {label} {required && <span className="text-[#DC2626]">*</span>}
        </label>
      )}

      <button
        type="button"
        onClick={openCalendar}
        className={`w-full bg-white border rounded-xl px-3 py-2.5 text-sm font-bold flex items-center justify-between gap-2 transition-all focus:outline-none focus:border-[#DC2626] focus:ring-4 focus:ring-red-500/10 ${
          error ? 'border-[#DC2626]' : 'border-[#E7E8EA]'
        } ${value ? 'text-[#111214]' : 'text-[#9CA1A6]'}`}
      >
        <span className="flex items-center gap-2 min-w-0 truncate" dir="ltr">
          <FaCalendarAlt className="text-[#DC2626]/70 text-xs shrink-0" />
          {value ? toDisplay(value, mode) : placeholder}
        </span>
        <FaChevronDown className={`text-xs text-[#9CA1A6] transition-transform shrink-0 ${open ? 'rotate-180' : ''}`} />
      </button>

      {error && <p className="text-[#DC2626] text-xs mt-1">{error}</p>}

      {open && (
        <div className="absolute z-40 mt-2 flex justify-center left-0 right-0">
          <div className="w-[288px] max-w-[calc(100vw-2rem)] bg-white border border-[#E7E8EA] rounded-2xl shadow-xl p-3 animate-[fade-in_.15s_ease]">
            {/* Miladi / Hijri toggle */}
            <div className="flex items-center p-0.5 bg-[#F7F7F5] rounded-[10px] mb-2">
              <button
                type="button"
                onClick={() => setMode('miladi')}
                className={`flex-1 py-1 rounded-lg text-xs font-bold transition-all ${mode === 'miladi' ? 'bg-white text-[#DC2626] shadow-sm border border-[#E7E8EA]' : 'text-[#62666D]'}`}
              >
                ميلادي
              </button>
              <button
                type="button"
                onClick={() => setMode('hijri')}
                className={`flex-1 py-1 rounded-lg text-xs font-bold transition-all ${mode === 'hijri' ? 'bg-white text-[#DC2626] shadow-sm border border-[#E7E8EA]' : 'text-[#62666D]'}`}
              >
                هجري
              </button>
            </div>

            {/* Month navigation */}
            <div className="flex items-center justify-between mb-2">
              <button
                type="button"
                onClick={() => move(-1)}
                disabled={!monthIsAllowed(new Date(year, month - 1, 1))}
                title="الشهر السابق"
                className="w-7 h-7 flex items-center justify-center rounded-full bg-[#F7F7F5] border border-[#E7E8EA] text-[#62666D] hover:text-[#DC2626] hover:border-[#FECACA] transition-all disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <FaChevronRight className="text-xs" />
              </button>
              <span className="text-[13px] font-black text-[#111214]">{headerLabel}</span>
              <button
                type="button"
                onClick={() => move(1)}
                disabled={!monthIsAllowed(new Date(year, month + 1, 1))}
                title="الشهر التالي"
                className="w-7 h-7 flex items-center justify-center rounded-full bg-[#F7F7F5] border border-[#E7E8EA] text-[#62666D] hover:text-[#DC2626] hover:border-[#FECACA] transition-all disabled:opacity-30 disabled:cursor-not-allowed"
              >
                <FaChevronLeft className="text-xs" />
              </button>
            </div>

            {/* Weekday headers */}
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {WEEKDAY_HEADERS.map((w, i) => (
                <span key={i} className="text-[11px] font-black text-[#9CA1A6] py-1">{w}</span>
              ))}
            </div>

            {/* Day cells */}
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {days.map((iso, i) => {
                if (!iso) return <span key={`e${i}`} />
                const isSel = iso === value
                const isToday = iso === today
                const isOutOfRange = (!!minDate && iso < minDate) || (!!maxDate && iso > maxDate)
                if (isOutOfRange) return <span key={iso} />
                const hijriCell = mode === 'hijri' ? toHijri(iso) : null
                const dayNum = hijriCell ? hijriCell.d : Number(iso.split('-')[2])
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => { onChange(iso); setOpen(false) }}
                    className="p-0.5"
                    title={toDisplay(iso, 'miladi')}
                  >
                    <div
                      className={`w-9 h-9 mx-auto flex flex-col items-center justify-center rounded-full text-xs font-bold transition-all ${
                        isSel
                          ? 'bg-gradient-to-br from-[#DC2626] to-[#9B1B30] text-white shadow-md shadow-red-500/25'
                          : isToday
                            ? 'text-[#DC2626] ring-1 ring-[#FECACA] bg-[#FFF1F2]'
                            : 'text-[#111214] hover:bg-[#FEE2E2] hover:text-[#DC2626]'
                      }`}
                    >
                      <span className="leading-none pt-1">{dayNum}</span>
                      {isToday && (
                        <span className={`leading-none mt-0.5 text-[9px] font-black ${isSel ? 'text-white' : 'text-[#DC2626]'}`}>
                          اليوم
                        </span>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Footer actions */}
            <div className="flex items-center justify-between gap-2 mt-2 pt-2 border-t border-[#F1F2F3]">
              <button
                type="button"
                onClick={() => { onChange(''); setOpen(false) }}
                className="text-xs font-bold text-[#9CA1A6] hover:text-[#DC2626] transition-colors px-2 py-1.5"
              >
                مسح
              </button>
              <button
                type="button"
                onClick={() => {
                  if ((minDate && today < minDate) || (maxDate && today > maxDate)) return
                  onChange(today)
                  setOpen(false)
                }}
                className="text-xs font-bold text-[#DC2626] hover:text-[#9B1B30] transition-colors px-2 py-1.5"
              >
                اليوم
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
