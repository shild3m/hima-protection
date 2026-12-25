'use client'

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { createClient } from '@/utils/supabase/client'
import {
  FaHandshake,
  FaSignOutAlt,
  FaArrowRight,
  FaCheckCircle,
  FaExclamationTriangle,
  FaSpinner,
  FaUserPlus,
  FaCar,
  FaTimes,
} from 'react-icons/fa'
import SelectList from '@/components/ui/SelectList'
import { createReferral, type VehicleSize } from '@/app/actions/referral'
import { isArabicTextOrNull, ARABIC_ONLY_ERROR } from '@/lib/arabic-text'
import SaudiPlate from '@/components/ui/SaudiPlate'

const SIZE_OPTIONS = [
  { value: '', label: 'بدون تحديد' },
  { value: 'small', label: 'صغيرة' },
  { value: 'medium', label: 'متوسطة' },
  { value: 'large', label: 'كبيرة' },
]

const SIZE_LABELS: Record<string, string> = {
  small: 'صغيرة',
  medium: 'متوسطة',
  large: 'كبيرة',
}

const AR_ONLY = /[\u0621-\u064A]/
const EN_LETTER = /[A-Za-z]/
const PLATE_AR_TO_LAT: Record<string, string> = {
  'ا': 'A', 'أ': 'A', 'إ': 'A', 'آ': 'A',
  'ب': 'B', 'ح': 'J', 'ج': 'J', 'د': 'D', 'ر': 'R', 'س': 'S',
  'ص': 'X', 'ط': 'T', 'ع': 'E', 'ق': 'G', 'ك': 'K', 'ل': 'L',
  'م': 'M', 'ن': 'N', 'ه': 'H', 'و': 'U', 'ى': 'V', 'ي': 'V',
}
const PLATE_LAT_TO_AR: Record<string, string> = {
  A: 'ا', B: 'ب', J: 'ح', D: 'د', R: 'ر', S: 'س', X: 'ص', T: 'ط',
  E: 'ع', G: 'ق', K: 'ك', L: 'ل', M: 'م', N: 'ن', H: 'هـ', U: 'و', V: 'ى',
}
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'
function toWesternDigits(input: string): string {
  return input.replace(/[٠-٩]/g, d => String(ARABIC_DIGITS.indexOf(d)))
}
function toArabicDigits(input: string): string {
  return input.replace(/[0-9]/g, d => ARABIC_DIGITS[Number(d)])
}
function normalizePlateLetters(raw: string): string {
  const out: string[] = []
  for (const ch of raw.replace(/[\u064B-\u065F\u0670]/g, '')) {
    if (AR_ONLY.test(ch)) {
      out.push(PLATE_AR_TO_LAT[ch] ? ch : '') // keep only allowed Arabic letters
    } else if (EN_LETTER.test(ch)) {
      const ar = PLATE_LAT_TO_AR[ch.toUpperCase()]
      if (ar) out.push(ar)
    }
    // ignore anything else
  }
  // Store as spaced Arabic letters for readability; SaudiPlate accepts spaced input.
  return out.filter(Boolean).slice(0, 3).join(' ')
}
function plateLettersLatin(arLetters: string): string {
  return Array.from((arLetters || '').replace(/\s+/g, '')).map(ch => PLATE_AR_TO_LAT[ch] || '').filter(Boolean).join(' ')
}
function normalizePlateDigits(raw: string): string {
  // Digits only (0-9), max 4.
  return toWesternDigits(raw).replace(/[^0-9]/g, '').slice(0, 4)
}
function buildPlateValue(letters: string, digits: string): string {
  return letters.trim() + ' ' + toWesternDigits(digits).trim()
}
function isValidSaudiPlate(letters: string, digits: string): boolean {
  const l = letters.trim()
  const d = toWesternDigits(digits).trim()
  return l.length === 3 && d.length >= 1 && d.length <= 4 && /^[0-9]+$/.test(d)
}

const EMPTY = {
  customer_name: '',
  customer_phone: '',
  car_make: '',
  car_model: '',
  car_year: '',
  car_color: '',
  vin: '',
  plate_letters: '',
  plate_digits: '',
  size: '',
  notes: '',
}

export default function NewCustomerForm({ businessName }: { businessName: string }) {
  const router = useRouter()
  const [form, setForm] = useState(EMPTY)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<{ code: string; vin: string; plate: string; size: string } | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)

  async function logout() {
    setLoggingOut(true)
    const supabase = createClient()
    await supabase.auth.signOut()
    router.replace('/dealer-login')
  }

  function validate() {
    const errs: Record<string, string> = {}
    const name = form.customer_name.trim()
    const phone = form.customer_phone.replace(/[^0-9]/g, '')
    if (name.length < 2 || name.length > 200) errs.customer_name = 'اسم العميل مطلوب (حرفان على الأقل)'
    if (phone.length < 5 || phone.length > 10) errs.customer_phone = 'رقم الجوال غير صحيح (10 أرقام كحد أقصى)'
    if (!isArabicTextOrNull(form.car_make) || !isArabicTextOrNull(form.car_model) || !isArabicTextOrNull(form.car_color)) {
      errs.car = ARABIC_ONLY_ERROR
    }
    const year = form.car_year.trim()
    if (year && (!/^[0-9]{4}$/.test(year) || Number(year) < 1900 || Number(year) > new Date().getFullYear() + 1)) {
      errs.car_year = 'سنة الصنع غير صحيحة'
    }
    if (!form.vin.trim()) {
      errs.vin = 'الرقم التسلسلي مطلوب'
    } else if (!/^[0-9]+$/.test(form.vin.trim()) || form.vin.trim().length > 32) {
      errs.vin = 'الرقم التسلسلي يقبل أرقاماً فقط (32 حرفاً كحد أقصى)'
    }
    const plateLetters = form.plate_letters.trim()
    const plateDigits = toWesternDigits(form.plate_digits).trim()
    if (plateLetters.length !== 3) {
      errs.plate = 'حروف اللوحة مطلوبة (3 حروف)'
    } else if (!/^[0-9]{1,4}$/.test(plateDigits)) {
      errs.plate = 'أرقام اللوحة مطلوبة (حتى 4 أرقام)'
    }
    return errs
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    const errs = validate()
    setErrors(errs)
    if (Object.keys(errs).length > 0) return
    setConfirmOpen(true)
  }

  async function submitConfirmed() {
    if (submitting) return
    setSubmitting(true)
    setError('')
    try {
      const plateNumber = buildPlateValue(form.plate_letters, form.plate_digits)
      const result = await createReferral({
        customer_name: form.customer_name.trim(),
        customer_phone: form.customer_phone.replace(/[^0-9]/g, ''),
        car_make: form.car_make.trim() || undefined,
        car_model: form.car_model.trim() || undefined,
        car_year: form.car_year.trim() ? Number(form.car_year.trim()) : undefined,
        car_color: form.car_color.trim() || undefined,
        vin: form.vin.trim(),
        plate_number: plateNumber,
        size: (form.size || undefined) as VehicleSize | undefined,
        notes: form.notes.trim() || undefined,
      })
      if (!result.success || !result.referral_code) {
        setError(result.error || 'تعذر تسجيل العميل')
        return
      }
      setConfirmOpen(false)
      setCreated({
        code: result.referral_code,
        vin: form.vin.trim(),
        plate: plateNumber,
        size: form.size ? SIZE_LABELS[form.size] || '' : '',
      })
      setForm(EMPTY)
      setErrors({})
    } catch {
      setError('حدث خطأ غير متوقع')
    } finally {
      setSubmitting(false)
    }
  }

  const inputClass = (key: string) =>
    `w-full h-11 bg-white border ${errors[key] ? 'border-[#DC2626]' : 'border-[#E7E8EA]'} rounded-xl px-3.5 text-sm text-[#111214] placeholder-[#9A9DA3] focus:outline-none focus:border-[#C4121A] focus:ring-4 focus:ring-[#C4121A]/10 transition-all`

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-[#111214]" dir="rtl">
      <header className="bg-white border-b border-[#E7E8EA] sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-5 sm:px-8 h-18 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white border border-[#E7E8EA] flex items-center justify-center shrink-0 overflow-hidden p-1">
              <Image src="/hima-logo.png" alt="الحماية" width={40} height={40} className="w-full h-full object-contain" priority />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-black text-[#111214]">بوابة الشركاء</div>
              <div className="text-[11px] text-[#9A9DA3] truncate">{businessName}</div>
            </div>
          </div>
          <button
            onClick={logout}
            disabled={loggingOut}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#E7E8EA] bg-white hover:bg-[#FEF2F2] hover:border-[#FECACA] hover:text-[#DC2626] text-xs font-bold text-[#62666D] transition-all disabled:opacity-50"
          >
            <FaSignOutAlt className="text-[11px]" /> تسجيل الخروج
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-5 sm:px-8 py-8 space-y-6">
        <Link
          href="/partner"
          className="inline-flex items-center gap-2 text-sm font-bold text-[#62666D] hover:text-[#111214] transition-colors"
        >
          <FaArrowRight /> العودة لعمولاتي
        </Link>

        {created ? (
          <div className="bg-white border border-[#E7E8EA] rounded-3xl p-8 sm:p-10 shadow-sm text-center">
            <div className="w-16 h-16 bg-[#ECFDF5] rounded-2xl flex items-center justify-center mx-auto mb-4">
              <FaCheckCircle className="text-[#059669] text-3xl" />
            </div>
            <h1 className="text-2xl font-black">تم تسجيل العميل بنجاح</h1>
            <p className="text-sm text-[#62666D] mt-2">احتفظ بكود الإحالة لمتابعة حالة العميل وعمولتك</p>
            <div className="mt-6 inline-flex flex-col items-center gap-1 bg-[#F7F7F5] border border-[#E7E8EA] rounded-2xl px-8 py-4">
              <span className="text-[11px] font-bold text-[#9A9DA3]">كود الإحالة</span>
              <span className="text-xl font-black tracking-wider text-[#C4121A]" dir="ltr">{created.code}</span>
            </div>
            {created.plate && (
              <div className="mt-6 flex flex-col items-center gap-2">
                <span className="text-[11px] font-bold text-[#9A9DA3]">رقم اللوحة</span>
                <SaudiPlate plate={created.plate} />
              </div>
            )}
            {(created.vin || created.size) && (
              <div className="flex flex-wrap items-center justify-center gap-3 mt-4 text-xs font-bold text-[#62666D]">
                {created.vin && <span className="bg-[#F7F7F5] rounded-xl px-3 py-2">الرقم التسلسلي: <span dir="ltr">{created.vin}</span></span>}
                {created.size && <span className="bg-[#F7F7F5] rounded-xl px-3 py-2">حجم السيارة: {created.size}</span>}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
              <Link
                href="/partner"
                className="px-6 py-3 bg-[#C4121A] hover:bg-[#9E0E15] text-white rounded-xl text-sm font-bold transition-colors"
              >
                العودة لعمولاتي
              </Link>
              <button
                onClick={() => setCreated(null)}
                className="px-6 py-3 bg-[#F1F2F3] hover:bg-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-colors"
              >
                إضافة عميل آخر
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="bg-white border border-[#E7E8EA] rounded-3xl shadow-sm overflow-hidden">
            <div className="relative overflow-hidden bg-[#141518] text-white p-7 sm:p-8">
              <div className="absolute inset-0 bg-gradient-to-l from-[#C4121A]/25 via-transparent to-transparent" />
              <div className="relative z-10">
                <span className="inline-flex items-center gap-2 text-[11px] font-bold text-[#FCA5A5] bg-[#C4121A]/15 border border-[#C4121A]/25 rounded-full px-3 py-1 mb-3">
                  <FaUserPlus className="text-[10px]" /> إحالة جديدة
                </span>
                <h1 className="text-2xl font-black">إضافة عميل جديد</h1>
                <p className="text-sm text-[#A8ABB4] mt-1.5">إنشاء إحالة جديدة</p>
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-7">
              {error && (
                <div className="flex items-center gap-2 bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3.5 text-sm font-bold text-[#DC2626]">
                  <FaExclamationTriangle className="shrink-0 text-xs" /> {error}
                </div>
              )}

              <section className="space-y-4">
                <h2 className="text-sm font-black text-[#111214] border-b border-[#F1F2F3] pb-2">بيانات العميل</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">اسم العميل *</label>
                    <input
                      type="text"
                      value={form.customer_name}
                      onChange={e => { setForm(p => ({ ...p, customer_name: e.target.value })); setErrors(err => ({ ...err, customer_name: '' })) }}
                      placeholder="الاسم الكامل"
                      className={inputClass('customer_name')}
                      autoComplete="off"
                    />
                    {errors.customer_name && <p className="text-[11px] font-bold text-[#DC2626] mt-1">{errors.customer_name}</p>}
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">رقم الجوال *</label>
                    <input
                      type="tel"
                      dir="ltr"
                      inputMode="numeric"
                      maxLength={10}
                      value={form.customer_phone}
                      onChange={e => { setForm(p => ({ ...p, customer_phone: e.target.value.replace(/[^0-9]/g, '').slice(0, 10) })); setErrors(err => ({ ...err, customer_phone: '' })) }}
                      placeholder="05XXXXXXXX"
                      className={`${inputClass('customer_phone')} text-left`}
                      autoComplete="off"
                    />
                    {errors.customer_phone && <p className="text-[11px] font-bold text-[#DC2626] mt-1">{errors.customer_phone}</p>}
                  </div>
                </div>
              </section>

              <section className="space-y-4">
                <h2 className="text-sm font-black text-[#111214] border-b border-[#F1F2F3] pb-2 flex items-center gap-2">
                  <FaCar className="text-[#C4121A] text-xs" /> بيانات السيارة
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">الرقم التسلسلي *</label>
                    <input
                      type="text"
                      dir="ltr"
                      inputMode="numeric"
                      maxLength={32}
                      required
                      value={form.vin}
                      onChange={e => { setForm(p => ({ ...p, vin: e.target.value.replace(/[^0-9]/g, '') })); setErrors(err => ({ ...err, vin: '' })) }}
                      placeholder="أرقام فقط"
                      className={`${inputClass('vin')} text-left`}
                      autoComplete="off"
                    />
                    {errors.vin && <p className="text-[11px] font-bold text-[#DC2626] mt-1">{errors.vin}</p>}
                  </div>
                  <div className="sm:col-span-2">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">حروف اللوحة *</label>
                        <input
                          type="text"
                          required
                          value={form.plate_letters}
                          onChange={e => { setForm(p => ({ ...p, plate_letters: normalizePlateLetters(e.target.value) })); setErrors(err => ({ ...err, plate: '' })) }}
                          placeholder="ادخل حروف اللوحة (عربي أو إنجليزي)"
                          className={inputClass('plate')}
                          autoComplete="off"
                          maxLength={6}
                        />
                        {form.plate_letters && (
                          <p className="text-[10px] text-[#9A9DA3] mt-1" dir="ltr">EN: {plateLettersLatin(form.plate_letters)}</p>
                        )}
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">رقم اللوحة *</label>
                        <input
                          type="text"
                          dir="ltr"
                          inputMode="numeric"
                          required
                          value={form.plate_digits}
                          onChange={e => { setForm(p => ({ ...p, plate_digits: normalizePlateDigits(e.target.value) })); setErrors(err => ({ ...err, plate: '' })) }}
                          placeholder="ادخل رقم اللوحة"
                          className={`${inputClass('plate')} text-left`}
                          autoComplete="off"
                          maxLength={4}
                        />
                      </div>
                    </div>
                    {errors.plate && <p className="text-[11px] font-bold text-[#DC2626] mt-1.5">{errors.plate}</p>}
                    {(form.plate_letters || form.plate_digits) && (
                      <div className="mt-3 flex justify-center">
                        <SaudiPlate plate={buildPlateValue(form.plate_letters, form.plate_digits)} className="scale-[0.72] origin-center" />
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">حجم السيارة</label>
                    <SelectList
                      value={form.size}
                      onChange={v => setForm(p => ({ ...p, size: String(v || '') }))}
                      options={SIZE_OPTIONS}
                      placeholder="بدون تحديد"
                      ariaLabel="حجم السيارة"
                      portal
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">الشركة الصانعة</label>
                    <input
                      type="text"
                      value={form.car_make}
                      onChange={e => { setForm(p => ({ ...p, car_make: e.target.value })); setErrors(err => ({ ...err, car: '' })) }}
                      placeholder="تويوتا"
                      className={inputClass('car_make')}
                      autoComplete="off"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">نوع السيارة</label>
                    <input
                      type="text"
                      value={form.car_model}
                      onChange={e => { setForm(p => ({ ...p, car_model: e.target.value })); setErrors(err => ({ ...err, car: '' })) }}
                      placeholder="كامري"
                      className={inputClass('car_model')}
                      autoComplete="off"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">سنة الصنع</label>
                    <input
                      type="text"
                      dir="ltr"
                      inputMode="numeric"
                      maxLength={4}
                      value={form.car_year}
                      onChange={e => { setForm(p => ({ ...p, car_year: e.target.value.replace(/[^0-9]/g, '') })); setErrors(err => ({ ...err, car_year: '' })) }}
                      placeholder="2024"
                      className={`${inputClass('car_year')} text-left`}
                      autoComplete="off"
                    />
                    {errors.car_year && <p className="text-[11px] font-bold text-[#DC2626] mt-1">{errors.car_year}</p>}
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">اللون</label>
                    <input
                      type="text"
                      value={form.car_color}
                      onChange={e => { setForm(p => ({ ...p, car_color: e.target.value })); setErrors(err => ({ ...err, car: '' })) }}
                      placeholder="أبيض"
                      className={inputClass('car_color')}
                      autoComplete="off"
                    />
                  </div>
                </div>
                {errors.car && <p className="text-[11px] font-bold text-[#DC2626]">{errors.car}</p>}
              </section>

              <div>
                <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">ملاحظات</label>
                <textarea
                  rows={3}
                  value={form.notes}
                  onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
                  placeholder="أي تفاصيل إضافية..."
                  className="w-full bg-white border border-[#E7E8EA] rounded-xl p-3.5 text-sm text-[#111214] placeholder-[#9A9DA3] focus:outline-none focus:border-[#C4121A] focus:ring-4 focus:ring-[#C4121A]/10 transition-all"
                  autoComplete="off"
                />
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 h-12 bg-[#C4121A] hover:bg-[#9E0E15] text-white rounded-xl text-sm font-black transition-all disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {submitting ? <FaSpinner className="animate-spin text-sm" /> : <FaUserPlus className="text-sm" />}
                  {submitting ? 'جاري التسجيل...' : 'تسجيل العميل'}
                </button>
                <Link
                  href="/partner"
                  className="h-12 px-6 inline-flex items-center justify-center bg-[#F1F2F3] hover:bg-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-colors"
                >
                  إلغاء
                </Link>
              </div>
            </div>
          </form>
        )}
      </main>

      {confirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" onClick={() => { if (!submitting) setConfirmOpen(false) }}>
          <div className="bg-white border border-[#E7E8EA] rounded-3xl w-full max-w-md shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-6 py-5 border-b border-[#F1F2F3] flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="w-11 h-11 rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] text-[#D97706] flex items-center justify-center shrink-0">
                  <FaExclamationTriangle className="text-base" />
                </span>
                <div>
                  <h3 className="text-base font-black text-[#111214]">تأكيد إنشاء الإحالة</h3>
                  <p className="text-[11px] text-[#9A9DA3] mt-1 leading-relaxed">يرجى المراجعة قبل المتابعة.</p>
                </div>
              </div>
              <button onClick={() => { if (!submitting) setConfirmOpen(false) }} aria-label="إغلاق" className="text-[#62666D] hover:text-[#111214] p-2 rounded-xl hover:bg-[#F7F7F5] transition-all shrink-0">
                <FaTimes className="text-sm" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4">
              <div className="bg-[#FFFBF0] border border-[#FDE68A] rounded-2xl p-4">
                <p className="text-sm font-bold text-[#92400E] leading-relaxed">
                  بعد إنشاء الإحالة وتسجيل العميل، <span className="font-black text-[#78350F]">لا يمكن حذف العميل</span>.
                </p>
                <p className="text-[11px] text-[#A16207] mt-2 leading-relaxed">تأكد من صحة بيانات العميل والسيارة قبل التأكيد.</p>
              </div>

              <div className="bg-[#FAFAF9] border border-[#ECEDEC] rounded-2xl p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-3"><span className="text-[#9A9DA3] font-bold">العميل</span><span className="font-bold text-[#111214]">{form.customer_name.trim() || '—'}</span></div>
                <div className="flex items-center justify-between gap-3"><span className="text-[#9A9DA3] font-bold">رقم الجوال</span><span className="font-bold text-[#111214]" dir="ltr">{form.customer_phone || '—'}</span></div>
                <div className="flex items-center justify-between gap-3"><span className="text-[#9A9DA3] font-bold">اللوحة</span><span className="font-bold text-[#111214]" dir="ltr">{buildPlateValue(form.plate_letters, form.plate_digits).trim() || '—'}</span></div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-[#F1F2F3] bg-[#FCFCFB] flex items-center gap-3">
              <button
                type="button"
                onClick={submitConfirmed}
                disabled={submitting}
                className="flex-1 h-11 bg-[#C4121A] hover:bg-[#9E0E15] text-white rounded-xl text-sm font-black transition-all disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {submitting ? <FaSpinner className="animate-spin text-sm" /> : <FaUserPlus className="text-sm" />}
                {submitting ? 'جاري الإنشاء...' : 'تأكيد وإنشاء الإحالة'}
              </button>
              <button
                type="button"
                onClick={() => { if (!submitting) setConfirmOpen(false) }}
                disabled={submitting}
                className="h-11 px-5 bg-white hover:bg-[#F7F7F5] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all disabled:opacity-50"
              >
                مراجعة
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
