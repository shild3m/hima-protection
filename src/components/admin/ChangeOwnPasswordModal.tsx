'use client'

import { useState } from 'react'
import { changeOwnPassword } from '@/app/actions/user-passwords'
import { passwordChecks, validatePassword } from '@/lib/password-rules'
import { FaEye, FaEyeSlash, FaKey, FaSpinner, FaCheckCircle, FaTimes, FaExclamationTriangle } from 'react-icons/fa'

export default function ChangeOwnPasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [success, setSuccess] = useState(false)

  if (!open) return null

  const checks = passwordChecks(newPassword)
  const allValid = newPassword.length > 0 && checks.every(c => c.ok)

  const resetAndClose = () => {
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setError('')
    setSuccess(false)
    setShow(false)
    onClose()
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    const policyError = validatePassword(newPassword.trim())
    if (policyError) { setError(policyError); return }
    if (newPassword.trim() !== confirmPassword.trim()) {
      setError('تأكيد كلمة المرور غير مطابق')
      return
    }
    if (!currentPassword) {
      setError('أدخل كلمة المرور الحالية')
      return
    }
    setSaving(true)
    try {
      const result = await changeOwnPassword(currentPassword, newPassword, confirmPassword)
      if (result.success) {
        setSuccess(true)
        setTimeout(resetAndClose, 1200)
      } else {
        setError(result.error || 'حدث خطأ')
      }
    } catch {
      setError('حدث خطأ غير متوقع')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" dir="rtl">
      <div className="bg-white border border-[#E7E8EA] rounded-3xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E7E8EA]">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#C4121A]/10 text-[#C4121A] flex items-center justify-center">
              <FaKey className="text-sm" />
            </span>
            <h3 className="text-[#111214] font-black">تغيير كلمة المرور</h3>
          </div>
          <button type="button" onClick={resetAndClose} className="p-1.5 rounded-lg hover:bg-[#F1F2F3] text-[#62666D]"><FaTimes className="text-sm" /></button>
        </div>

        {success ? (
          <div className="p-8 text-center">
            <div className="w-14 h-14 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] flex items-center justify-center mx-auto">
              <FaCheckCircle className="text-[#059669] text-2xl" />
            </div>
            <p className="text-sm font-black text-[#111214] mt-4">تم تغيير كلمة المرور بنجاح</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div className="flex items-start gap-2 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2.5 text-xs font-bold text-[#DC2626]">
                <FaExclamationTriangle className="text-sm shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-[#62666D] mb-1 block">كلمة المرور الحالية *</label>
              <div className="relative">
                <input
                  type={show ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={e => { setCurrentPassword(e.target.value); setError('') }}
                  className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 pl-10 text-sm text-[#111214] focus:outline-none focus:border-[#C4121A]"
                  placeholder="أدخل كلمة المرور الحالية"
                  dir="ltr"
                  autoComplete="current-password"
                  autoFocus
                />
                <button type="button" onClick={() => setShow(v => !v)} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9A9DA3] hover:text-[#62666D]" aria-label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>
                  {show ? <FaEyeSlash className="text-sm" /> : <FaEye className="text-sm" />}
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#62666D] mb-1 block">كلمة المرور الجديدة *</label>
              <div className="relative">
                <input
                  type={show ? 'text' : 'password'}
                  value={newPassword}
                  maxLength={72}
                  onChange={e => { setNewPassword(e.target.value); setError('') }}
                  className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 pl-10 text-sm text-[#111214] focus:outline-none focus:border-[#C4121A]"
                  placeholder="أدخل كلمة المرور الجديدة"
                  dir="ltr"
                  autoComplete="new-password"
                />
                <button type="button" onClick={() => setShow(v => !v)} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9A9DA3] hover:text-[#62666D]" aria-label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>
                  {show ? <FaEyeSlash className="text-sm" /> : <FaEye className="text-sm" />}
                </button>
              </div>
              <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1">
                {checks.map(c => (
                  <div key={c.label} className={`flex items-center gap-1.5 text-[10px] font-bold transition-colors ${c.ok ? 'text-[#059669]' : 'text-[#9CA3AF]'}`}>
                    <span className={`w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0 text-[9px] ${c.ok ? 'bg-[#ECFDF5] text-[#059669]' : 'bg-[#F3F4F6] text-[#9CA3AF]'}`}>
                      {c.ok ? '✓' : '•'}
                    </span>
                    {c.label}
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#62666D] mb-1 block">تأكيد كلمة المرور الجديدة *</label>
              <div className="relative">
                <input
                  type={show ? 'text' : 'password'}
                  value={confirmPassword}
                  maxLength={72}
                  onChange={e => { setConfirmPassword(e.target.value); setError('') }}
                  className="w-full bg-white border border-[#E7E8EA] rounded-xl px-3 py-2.5 pl-10 text-sm text-[#111214] focus:outline-none focus:border-[#C4121A]"
                  placeholder="أعد إدخال كلمة المرور الجديدة"
                  dir="ltr"
                  autoComplete="new-password"
                />
                <button type="button" onClick={() => setShow(v => !v)} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9A9DA3] hover:text-[#62666D]" aria-label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>
                  {show ? <FaEyeSlash className="text-sm" /> : <FaEye className="text-sm" />}
                </button>
              </div>
              {confirmPassword && (
                <p className={`mt-1.5 text-[11px] font-bold ${confirmPassword === newPassword ? 'text-[#059669]' : 'text-[#DC2626]'}`}>
                  {confirmPassword === newPassword ? '✓ متطابقتان' : '✗ غير متطابقتين'}
                </p>
              )}
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="submit"
                disabled={saving || !allValid || confirmPassword !== newPassword || !currentPassword}
                className="flex-1 px-4 py-2.5 bg-[#C4121A] hover:bg-[#A90F16] text-white rounded-xl text-sm font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {saving ? <><FaSpinner className="animate-spin" /> جاري الحفظ...</> : 'حفظ كلمة المرور'}
              </button>
              <button type="button" onClick={resetAndClose} className="px-4 py-2.5 bg-[#F7F7F5] border border-[#E7E8EA] text-[#62666D] rounded-xl text-sm font-bold">إلغاء</button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
