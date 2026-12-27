'use client'

import { useState } from 'react'
import { FaCheckCircle, FaCopy, FaCheck, FaSpinner, FaExclamationTriangle, FaSignInAlt } from 'react-icons/fa'

interface CredentialsModalProps {
  email: string
  password: string
  /** e.g. "تم إنشاء الموظف بنجاح" */
  title: string
  /** who must change the password: "الموظف" | "الشريك" */
  who: string
  /** optional destination button, e.g. "/partner" */
  loginPath?: string
  /** label of the destination button */
  goLabel?: string
  onClose: () => void
}

/**
 * The one shared "created credentials" dialog (staff + dealers).
 * Shows the one-time login data with a copy button per field and a
 * copy-all button that gives feedback (spinner -> checkmark).
 */
export default function CredentialsModal({
  email,
  password,
  title,
  who,
  loginPath,
  goLabel = 'فتح صفحة الدخول',
  onClose,
}: CredentialsModalProps) {
  const [copiedField, setCopiedField] = useState<'email' | 'password' | null>(null)
  const [failedField, setFailedField] = useState<'email' | 'password' | null>(null)
  const [copyAll, setCopyAll] = useState<'idle' | 'copying' | 'done' | 'failed'>('idle')

  /** Clipboard API first, legacy execCommand as fallback. */
  const copyText = async (value: string): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(value)
      return true
    } catch {
      try {
        const ta = document.createElement('textarea')
        ta.value = value
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        const ok = document.execCommand('copy')
        document.body.removeChild(ta)
        return ok
      } catch {
        return false
      }
    }
  }

  const copyField = async (value: string, field: 'email' | 'password') => {
    const ok = await copyText(value)
    if (ok) {
      setCopiedField(field)
      setFailedField(null)
      window.setTimeout(() => setCopiedField(null), 1600)
    } else {
      setFailedField(field)
      window.setTimeout(() => setFailedField(null), 1600)
    }
  }

  const handleCopyAll = async () => {
    if (copyAll !== 'idle') return
    setCopyAll('copying')
    const ok = await copyText(`${email}\n${password}`)
    if (ok) {
      window.setTimeout(() => setCopyAll('done'), 400)
      window.setTimeout(() => setCopyAll('idle'), 2600)
    } else {
      setCopyAll('failed')
      window.setTimeout(() => setCopyAll('idle'), 1800)
    }
  }

  const renderCopyButton = (field: 'email' | 'password', value: string) => {
    const copied = copiedField === field
    const failed = failedField === field
    return (
      <button
        type="button"
        onClick={() => copyField(value, field)}
        title={copied ? 'تم النسخ' : failed ? 'تعذر النسخ' : 'نسخ'}
        aria-label={copied ? 'تم النسخ' : failed ? 'تعذر النسخ' : `نسخ ${field === 'email' ? 'البريد' : 'كلمة المرور'}`}
        className={`shrink-0 p-2 rounded-lg border transition-all ${
          copied
            ? 'bg-[#ECFDF5] border-[#A7F3D0] text-[#059669]'
            : failed
              ? 'bg-[#FEF2F2] border-[#FECACA] text-[#DC2626]'
              : 'bg-white border-[#E7E8EA] text-[#62666D] hover:text-[#111214] hover:border-[#D1D5DB]'
        }`}
      >
        {copied ? <FaCheck className="text-xs" /> : <FaCopy className="text-xs" />}
      </button>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white border border-[#E7E8EA] rounded-3xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="relative px-6 pt-8 pb-6 text-center bg-gradient-to-b from-[#ECFDF5] to-white border-b border-[#F1F2F3]">
          <div className="w-14 h-14 rounded-2xl bg-[#059669] flex items-center justify-center mx-auto shadow-lg shadow-[#059669]/25">
            <FaCheckCircle className="text-white text-xl" />
          </div>
          <h3 className="text-lg font-black text-[#111214] mt-4">{title}</h3>
          <p className="text-xs text-[#62666D] mt-1.5 leading-relaxed">بيانات الدخول، تُعرض مرة واحدة فقط، احفظها الآن</p>
        </div>

        <div className="p-6 space-y-4">
          <div className="bg-[#FAFAF9] border border-[#ECEDEC] rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <div className="text-[11px] font-bold text-[#9A9DA3] mb-1">البريد الإلكتروني</div>
                <div className="font-bold text-[#111214] select-all text-sm truncate" dir="ltr">{email}</div>
              </div>
              {renderCopyButton('email', email)}
            </div>
            <div className="h-px bg-[#ECEDEC]" />
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <div className="text-[11px] font-bold text-[#9A9DA3] mb-1">كلمة المرور الأولية</div>
                <div className="font-black text-[#111214] select-all text-sm tracking-wide" dir="ltr">{password}</div>
              </div>
              {renderCopyButton('password', password)}
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3 py-2.5">
            <FaExclamationTriangle className="text-[#D97706] text-xs shrink-0 mt-0.5" />
            <p className="text-[11px] text-[#92400E] leading-relaxed font-bold">
              سيُطلب من {who} تغيير كلمة المرور تلقائياً عند أول تسجيل دخول.
            </p>
          </div>

          {loginPath && (
            <a
              href={loginPath}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] rounded-xl text-sm font-bold transition-all"
            >
              <FaSignInAlt className="text-xs" />
              {goLabel}
              <span className="font-black text-[11px] text-[#9A9DA3]" dir="ltr">{loginPath}</span>
            </a>
          )}

          <div className="flex gap-3">
            <button
              type="button"
              onClick={handleCopyAll}
              disabled={copyAll === 'copying'}
              className="flex-1 px-4 py-2.5 bg-[#111214] hover:bg-[#1A1C22] text-white rounded-xl text-sm font-bold transition-all disabled:opacity-70 flex items-center justify-center gap-2"
            >
              {copyAll === 'copying' && <><FaSpinner className="animate-spin text-sm" /> جاري النسخ...</>}
              {copyAll === 'done' && <><FaCheck className="text-sm" /> تم النسخ</>}
              {copyAll === 'failed' && <>تعذر النسخ، حدّد النص يدوياً</>}
              {copyAll === 'idle' && <>نسخ البيانات</>}
            </button>
            <button
              onClick={onClose}
              className="flex-1 px-4 py-2.5 bg-[#F7F7F5] hover:bg-[#F1F2F3] border border-[#E7E8EA] text-[#111214] rounded-xl text-sm font-bold transition-all"
            >
              فهمت، أكمل
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
