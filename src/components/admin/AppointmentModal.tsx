'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { FaTimes, FaCalendarAlt, FaClock, FaSpinner, FaExclamationTriangle, FaCheckCircle, FaShieldAlt } from 'react-icons/fa'
import DatePicker from '@/components/ui/DatePicker'
import AppointmentDurationSelect from '@/components/admin/AppointmentDurationSelect'
import { SLOT_TIMES, WORKSHOP_CAPACITY, formatTimeLabel, formatDateTimeLabel } from '@/lib/workshop'
import {
  getDayAvailability,
  saveAppointment,
  checkAppointment,
} from '@/app/actions/workshop'

interface AppointmentModalProps {
  bookingId: string
  customerName: string
  serviceName: string
  initialDate?: string | null
  initialTime?: string | null
  initialDurationMinutes?: number
  /** Extra action after the appointment is saved (e.g. move status to contacted). */
  onSaved?: () => void | Promise<void>
  /** Secondary action, e.g. «تحديث الحالة بدون موعد». */
  secondaryLabel?: string
  onSecondary?: () => void | Promise<void>
  /** Rendered as the confirm label; defaults to «حفظ الموعد». */
  confirmLabel?: string
  onClose: () => void
}

const DURATION_OPTIONS = [
  { value: 30, label: 'نصف ساعة', hint: '30 دقيقة' },
  { value: 60, label: 'ساعة', hint: '60 دقيقة' },
  { value: 90, label: 'ساعة ونصف', hint: '90 دقيقة' },
  { value: 120, label: 'ساعتين', hint: '120 دقيقة' },
  { value: 240, label: '4 ساعات', hint: '240 دقيقة' },
  { value: 480, label: 'يوم عمل (8 ساعات)', hint: '480 دقيقة' },
  { value: 1440, label: 'يوم كامل', hint: '24 ساعة' },
  { value: 4320, label: '3 أيام', hint: '72 ساعة' },
  { value: 7200, label: '5 أيام', hint: '120 ساعة' },
]

function todayIso(): string {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

export default function AppointmentModal({
  bookingId,
  customerName,
  serviceName,
  initialDate,
  initialTime,
  initialDurationMinutes,
  onSaved,
  secondaryLabel,
  onSecondary,
  confirmLabel = 'حفظ الموعد',
  onClose,
}: AppointmentModalProps) {
  const [date, setDate] = useState(initialDate || todayIso())
  const [time, setTime] = useState((initialTime || '').slice(0, 5))
  const [duration, setDuration] = useState(initialDurationMinutes && initialDurationMinutes > 0 ? initialDurationMinutes : 60)
  const [slots, setSlots] = useState<Array<{ time: string; occupied: number; peak: number; peakAt: string; available: boolean; remaining: number }>>([])
  const [loadingSlots, setLoadingSlots] = useState(true)
  const [capacity, setCapacity] = useState(WORKSHOP_CAPACITY)
  const [busyNow, setBusyNow] = useState(0)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [confirmBusy, setConfirmBusy] = useState<{ message: string; nearest: { date: string; time: string } | null } | null>(null)

  const loadSlots = useCallback(async (targetDate: string, minutes: number) => {
    if (!targetDate) return
    setLoadingSlots(true)
    try {
      const res = await getDayAvailability({
        date: targetDate,
        durationMinutes: minutes,
        excludeBookingId: bookingId,
      })
      if (res.success && res.data) {
        setSlots(res.data.slots)
        setCapacity(res.data.capacity)
        const firstAvailable = res.data.slots.find((s) => s.available)
        setTime((prev) => {
          if (prev) return prev
          return firstAvailable ? firstAvailable.time : ''
        })
      }
    } catch {
      setError('تعذر جلب الأوقات المتاحة')
    } finally {
      setLoadingSlots(false)
    }
  }, [bookingId])

  useEffect(() => {
    loadSlots(date, duration)
  }, [date, duration, loadSlots])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const res = await checkAppointment({ bookingId, date, time: time || '09:00', durationMinutes: duration })
      if (!cancelled && res.success && res.data) setBusyNow(res.data.occupiedNow)
    })()
    return () => { cancelled = true }
  }, [bookingId, date, time, duration])

  const selectedSlot = useMemo(() => slots.find((s) => s.time === time) || null, [slots, time])
  const isBusySelection = !!selectedSlot && !selectedSlot.available

  const doSave = async (force: boolean) => {
    setSaving(true)
    setError('')
    try {
      const res = await saveAppointment({ bookingId, date, time, durationMinutes: duration, force })
      if (res.success) {
        if (onSaved) await onSaved()
        else onClose()
        return
      }
      if (res.needsConfirm) {
        setConfirmBusy({ message: res.message || 'هذا الوقت سيكون المركز فيه مشغول بخدمة عملاء آخرين — هل أنت متأكد من هذا التوقيت؟', nearest: res.nearest ?? null })
        return
      }
      setError(res.error || 'تعذر حفظ الموعد')
    } catch {
      setError('حدث خطأ غير متوقع')
    } finally {
      setSaving(false)
    }
  }

  const submit = async () => {
    if (!date || !time) {
      setError('اختر التاريخ والوقت أولاً')
      return
    }
    if (isBusySelection) {
      setConfirmBusy({ message: 'هذا الوقت سيكون المركز فيه مشغول بخدمة عملاء آخرين — هل أنت متأكد من هذا التوقيت؟', nearest: null })
      return
    }
    await doSave(false)
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 animate-[fade-in_.15s_ease]" onClick={() => { if (!saving) onClose() }}>
      <div
        className="bg-white rounded-3xl w-full max-w-2xl max-h-[92vh] overflow-y-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="تحديد موعد الحضور"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white border-b border-[#E7E8EA] px-5 py-4 flex items-center justify-between gap-3 rounded-t-3xl">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center text-[#DC2626] shrink-0">
              <FaCalendarAlt />
            </span>
            <div className="min-w-0">
              <h3 className="text-[#111214] font-black text-base leading-tight">تحديد موعد الحضور</h3>
              <p className="text-[#62666D] text-xs truncate mt-0.5">{customerName} · {serviceName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="إغلاق"
            className="w-9 h-9 rounded-xl bg-[#F7F7F5] hover:bg-[#FEE2E2] hover:text-[#DC2626] text-[#62666D] flex items-center justify-center transition-colors shrink-0"
          >
            <FaTimes className="text-sm" />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Workshop status */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F7F5] border border-[#E7E8EA] px-3 py-1.5 text-[11px] font-bold text-[#62666D]">
              <FaShieldAlt className="text-[#DC2626] text-[10px]" />
              المركز الآن: <b className="text-[#111214]">{busyNow} / {capacity}</b> سيارات
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] px-3 py-1.5 text-[11px] font-bold text-[#047857]">
              الطاقة القصوى {capacity} سيارات بنفس الوقت
            </span>
          </div>

          {/* Date + duration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <DatePicker
              value={date}
              onChange={(v) => setDate(v || todayIso())}
              label="تاريخ الحضور"
              required
              className="[&>button]:min-h-12"
            />
            <div>
              <label className="text-xs font-bold text-[#62666D] mb-1 block">
                مدة الخدمة المتوقعة <span className="text-[#DC2626]">*</span>
              </label>
              <AppointmentDurationSelect
                value={duration}
                onChange={setDuration}
                options={DURATION_OPTIONS}
                disabled={saving}
              />
              <div className="mt-2 flex min-h-9 items-center gap-1.5 rounded-lg bg-[#F7F7F5] px-2.5 py-2">
                <FaClock className="text-[11px] text-[#DC2626]/70" />
                <span className="text-[11px] font-bold text-[#9A9DA3]">الانتهاء المتوقع</span>
                <span className="mr-auto text-[11px] font-black text-[#4B4F55]">{formatDateTimeLabel(new Date(new Date(`${date}T${time || '09:00'}:00`).getTime() + duration * 60000))}</span>
              </div>
            </div>
          </div>

          {/* Slots */}
          <div>
            <label className="text-xs font-bold text-[#62666D] mb-2 block flex items-center gap-1.5">
              <FaClock className="text-[#DC2626] text-[11px]" />
              وقت الحضور <span className="text-[#DC2626]">*</span>
            </label>

            {loadingSlots ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" role="status" aria-label="جاري تحميل الأوقات">
                {SLOT_TIMES.slice(0, 8).map((t) => (
                  <div key={t} className="h-11 rounded-xl bg-[#F7F7F5] animate-pulse" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {slots.map((slot) => {
                  const selected = time === slot.time
                  return (
                    <button
                      key={slot.time}
                      type="button"
                      onClick={() => setTime(slot.time)}
                      className={`rounded-xl border px-2 py-2 text-center transition-all ${
                        selected
                          ? slot.available
                            ? 'bg-[#DC2626] border-[#DC2626] text-white shadow-sm'
                            : 'bg-[#FEF2F2] border-[#DC2626] text-[#DC2626] ring-2 ring-[#FECACA]'
                          : slot.available
                            ? 'bg-white border-[#E7E8EA] text-[#111214] hover:border-[#DC2626]/40 hover:bg-[#FEF2F2]'
                            : 'bg-[#FBFBFA] border-[#F1F2F3] text-[#9CA3AF] hover:border-[#FECACA]'
                      }`}
                    >
                      <span className="block text-xs font-black">{formatTimeLabel(slot.time)}</span>
                      <span className={`block text-[10px] font-bold mt-0.5 ${selected && slot.available ? 'text-white/85' : ''}`}>
                        {slot.available ? `${slot.remaining} متاح` : `ممتلئ ${slot.peak}/${capacity}`}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Availability banner */}
          {time && (
            isBusySelection ? (
              <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4">
                <div className="flex items-start gap-2.5">
                  <FaExclamationTriangle className="text-[#DC2626] mt-0.5 shrink-0" />
                  <div>
                    <p className="text-[#B91C1C] text-sm font-black">الوقت غير متاح</p>
                    <p className="text-[#DC2626]/85 text-xs mt-1 leading-relaxed">
                      الساعة {selectedSlot?.peakAt ? formatTimeLabel(selectedSlot.peakAt) : ''} بيكون بالمركز <b>{selectedSlot?.peak}</b> سيارات (الحد الأقصى <b>{capacity}</b>). تقدر تسجله بموافقتك كمدير.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-4">
                <div className="flex items-start gap-2.5">
                  <FaCheckCircle className="text-[#059669] mt-0.5 shrink-0" />
                  <div>
                    <p className="text-[#047857] text-sm font-black">الوقت متاح</p>
                    <p className="text-[#059669] text-xs mt-1">
                      عدد السيارات بهالفترة <b>{selectedSlot?.peak ?? 0}</b> من <b>{capacity}</b>.
                    </p>
                  </div>
                </div>
              </div>
            )
          )}

          {error && (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-[#DC2626] text-sm font-bold flex items-center gap-2">
              <FaExclamationTriangle className="shrink-0" />
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-white border-t border-[#E7E8EA] px-5 py-4 flex flex-wrap items-center justify-between gap-2 rounded-b-3xl">
          <div>
            {secondaryLabel && onSecondary && (
              <button
                type="button"
                onClick={async () => { setSaving(true); try { await onSecondary() } finally { setSaving(false) } }}
                disabled={saving}
                className="text-xs font-bold text-[#62666D] hover:text-[#111214] underline underline-offset-4 transition-colors disabled:opacity-50"
              >
                {secondaryLabel}
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2.5 rounded-xl border border-[#E7E8EA] text-[#62666D] hover:bg-[#F7F7F5] text-sm font-bold transition-colors disabled:opacity-50"
            >
              إلغاء
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={saving || !time}
              className="px-5 py-2.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              {saving ? <FaSpinner className="animate-spin" /> : <FaCalendarAlt />}
              {confirmLabel}
            </button>
          </div>
        </div>

        {/* Manager override confirmation */}
        {confirmBusy && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4" onClick={(e) => e.stopPropagation()}>
            <div className="bg-white rounded-2xl w-full max-w-md p-5 shadow-2xl">
              <div className="flex items-start gap-3 mb-4">
                <span className="w-10 h-10 rounded-xl bg-[#FEF2F2] border border-[#FECACA] flex items-center justify-center text-[#DC2626] shrink-0">
                  <FaExclamationTriangle />
                </span>
                <div>
                  <h4 className="text-[#111214] font-black text-base">تأكيد رغم الانشغال</h4>
                  <p className="text-[#62666D] text-sm mt-1 leading-relaxed">{confirmBusy.message}</p>
                </div>
              </div>

              {confirmBusy.nearest && (
                <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3.5 py-3 mb-4 text-xs font-bold text-[#B45309]">
                  أقرب وقت متاح: {formatTimeLabel(confirmBusy.nearest.time)} — {confirmBusy.nearest.date}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmBusy(null)}
                  disabled={saving}
                  className="px-4 py-2.5 rounded-xl border border-[#E7E8EA] text-[#62666D] hover:bg-[#F7F7F5] text-sm font-bold transition-colors"
                >
                  اختيار وقت آخر
                </button>
                <button
                  type="button"
                  onClick={() => doSave(true)}
                  disabled={saving}
                  className="px-4 py-2.5 rounded-xl bg-[#111214] hover:bg-[#DC2626] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
                >
                  {saving ? <FaSpinner className="animate-spin" /> : <FaShieldAlt />}
                  موافق، سجّل الموعد
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
