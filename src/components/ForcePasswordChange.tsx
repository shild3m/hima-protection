'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/utils/supabase/client'
import { passwordChecks, validatePassword } from '@/lib/password-rules'
import { FaEye, FaEyeSlash, FaKey, FaSpinner, FaCheckCircle, FaTimes } from 'react-icons/fa'

/**
 * Blocks the screen on the account's FIRST login while the one-time flag
 * `must_change_password` is set (it is set when the login account is created).
 * The flag is cleared once the user picks their own password, and a later
 * admin password reset keeps it untouched, so the prompt never comes back.
 * Uses auth user_metadata — no database changes required.
 */
export default function ForcePasswordChange() {
  const [open, setOpen] = useState(false)
  const [checking, setChecking] = useState(true)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    let cancelled = false
    const supabase = createClient()
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (cancelled) return
      const must = session?.user?.user_metadata?.must_change_password === true
      setOpen(must)
      setChecking(false)
    }).catch(() => { if (!cancelled) setChecking(false) })
    return () => { cancelled = true }
  }, [])

  if (checking || !open) return null

  const checks = passwordChecks(password)
  const allValid = password.length > 0 && checks.every(c => c.ok)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    const policyError = validatePassword(password)
    if (policyError) { setError(policyError); return }
    if (password !== confirm) { setError('كلمتا المرور غير متطابقتين'); return }
    setSubmitting(true)
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) { setError('انتهت الجلسة، سجّل الدخول مرة أخرى'); return }
      const { error: updError } = await supabase.auth.updateUser({
        password,
        data: { ...(user.user_metadata || {}), must_change_password: false },
      })
      if (updError) {
        setError(
          updError.message.includes('different')
            ? 'كلمة المرور الجديدة يجب أن تختلف عن كلمة المرور الحالية'
            : 'تعذر تحديث كلمة المرور، حاول مرة أخرى'
        )
        return
      }
      setDone(true)
      setTimeout(() => { window.location.reload() }, 1200)
    } catch {
      setError('حدث خطأ غير متوقع')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" dir="rtl">
      <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="relative px-6 pt-8 pb-6 text-center bg-gradient-to-b from-[#FEF2F2] to-white border-b border-[#F1F2F3]">
          <div className="w-14 h-14 rounded-2xl bg-[#C4121A] flex items-center justify-center mx-auto shadow-lg shadow-[#C4121A]/25">
            <FaKey className="text-white text-xl" />
          </div>
          <h2 className="text-lg font-black text-[#111214] mt-4">تغيير كلمة المرور مطلوب</h2>
          <p className="text-xs text-[#62666D] mt-1.5 leading-relaxed">
            هذه أول مرة تدخل فيها. حدّد كلمة مرور خاصة بك للمتابعة.
          </p>
        </div>

        {done ? (
          <div className="p-8 text-center">
            <div className="w-14 h-14 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center mx-auto">
              <FaCheckCircle className="text-[#059669] text-2xl" />
            </div>
            <p className="text-sm font-black text-[#111214] mt-4">تم تحديث كلمة المرور بنجاح</p>
            <p className="text-xs text-[#9A9DA3] mt-1">جاري تحويلك...</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2.5 text-xs font-bold text-[#DC2626]">
                <FaTimes className="text-sm shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-[#62666D] mb-1.5 block">كلمة المرور الجديدة *</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={e => { setPassword(e.target.value); setError('') }}
                  className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3.5 py-2.5 pl-10 text-sm text-[#111214] focus:outline-none focus:border-[#C4121A] focus:ring-4 focus:ring-[#C4121A]/10 transition-all"
                  placeholder="أدخل كلمة المرور الجديدة"
                  dir="ltr"
                  autoComplete="new-password"
                  autoFocus
                />
                <button type="button" onClick={() => setShowPassword(p => !p)} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9A9DA3] hover:text-[#62666D]" aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>
                  {showPassword ? <FaEyeSlash className="text-sm" /> : <FaEye className="text-sm" />}
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#62666D] mb-1.5 block">تأكيد كلمة المرور *</label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirm}
                onChange={e => { setConfirm(e.target.value); setError('') }}
                className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3.5 py-2.5 text-sm text-[#111214] focus:outline-none focus:border-[#C4121A] focus:ring-4 focus:ring-[#C4121A]/10 transition-all"
                placeholder="أعد إدخال كلمة المرور"
                dir="ltr"
                autoComplete="new-password"
              />
              {confirm && (
                <p className={`text-[11px] mt-1 font-bold ${confirm === password ? 'text-[#059669]' : 'text-[#DC2626]'}`}>
                  {confirm === password ? '✓ متطابقتان' : '✗ غير متطابقتين'}
                </p>
              )}
            </div>

            <div className="bg-[#FAFAF9] border border-[#ECEDEC] rounded-xl p-3.5 space-y-1.5">
              {checks.map(c => (
                <div key={c.label} className="flex items-center gap-2 text-[11px] font-bold">
                  <span className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 text-[9px] ${c.ok ? 'bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0]' : 'bg-[#F7F7F5] text-[#B7B9BE] border border-[#E7E8EA]'}`}>
                    {c.ok ? '✓' : '•'}
                  </span>
                  <span className={c.ok ? 'text-[#047857]' : 'text-[#8A8D92]'}>{c.label}</span>
                </div>
              ))}
            </div>

            <button
              type="submit"
              disabled={submitting || !allValid || password !== confirm}
              className="w-full h-11 bg-[#C4121A] hover:bg-[#A90F16] text-white rounded-xl text-sm font-black transition-all disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {submitting ? <><FaSpinner className="animate-spin text-sm" /> جاري الحفظ...</> : 'تحديث كلمة المرور والمتابعة'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
