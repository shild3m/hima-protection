'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/utils/supabase/client'
import { FaShieldAlt, FaEye, FaEyeSlash, FaArrowRight, FaHandshake, FaSpinner } from 'react-icons/fa'

export default function DealerLoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [checkingSession, setCheckingSession] = useState(true)
  const [showPassword, setShowPassword] = useState(false)

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        fetch('/api/check-staff', { method: 'POST' })
          .then(r => r.json())
          .then(d => {
            if (d.role === 'dealer') router.replace('/partner')
            else setCheckingSession(false)
          })
          .catch(() => setCheckingSession(false))
      } else {
        setCheckingSession(false)
      }
    }).catch(() => setCheckingSession(false))
  }, [router])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const supabase = createClient()
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })

      if (authError) {
        setError('البريد الإلكتروني أو كلمة المرور غير صحيحة')
        setLoading(false)
        return
      }

      const res = await fetch('/api/check-staff', { method: 'POST' })
      const data = await res.json()

      if (data.role !== 'dealer') {
        setError('هذا الحساب غير مصرح له بدخول بوابة الشركاء')
        await supabase.auth.signOut()
        setLoading(false)
        return
      }

      router.replace('/partner')
    } catch {
      setError('حدث خطأ أثناء تسجيل الدخول، حاول مرة أخرى')
      setLoading(false)
    }
  }

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#F7F7F5] flex items-center justify-center" dir="rtl">
        <FaSpinner className="animate-spin text-[#C4121A] text-3xl" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#F7F7F5] flex" dir="rtl">
      {/* Side brand panel */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden items-center justify-center bg-[#0F1012]">
        <div className="absolute inset-0 bg-gradient-to-bl from-[#C4121A]/30 via-[#0F1012] to-[#0F1012]" />
        <div className="absolute top-1/4 right-1/4 w-[420px] h-[420px] bg-[#C4121A]/10 rounded-full blur-[110px]" />
        <div className="relative z-10 text-center px-14">
          <div className="w-20 h-20 bg-[#C4121A] rounded-3xl flex items-center justify-center mx-auto mb-8 shadow-2xl shadow-[#C4121A]/30">
            <FaHandshake className="text-white text-4xl" />
          </div>
          <h2 className="text-4xl font-black text-white mb-4">بوابة الشركاء</h2>
          <p className="text-[#B6B8C0] text-lg leading-loose">
            مساحتك الخاصة لمتابعة إحالاتك وعمولاتك بكل وضوح وخصوصية
          </p>
          <div className="mt-10 inline-flex items-center gap-3 px-5 py-3 rounded-2xl bg-white/5 border border-white/10 text-[#D8DAE0] text-sm">
            <FaShieldAlt className="text-[#C4121A]" />
            حسابك الخاص &middot; بياناتك فقط
          </div>
        </div>
      </div>

      {/* Login form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="lg:hidden text-center mb-8">
            <div className="w-14 h-14 bg-[#C4121A] rounded-2xl flex items-center justify-center mx-auto mb-4">
              <FaHandshake className="text-white text-2xl" />
            </div>
            <h1 className="text-2xl font-black text-[#111214]">بوابة الشركاء</h1>
          </div>

          <div className="bg-white border border-[#E7E8EA] rounded-3xl shadow-sm p-8 sm:p-10">
            <div className="mb-8">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-[#C4121A] bg-[#C4121A]/5 border border-[#C4121A]/10 rounded-full px-3 py-1 mb-4">
                <FaShieldAlt className="text-[10px]" /> دخول الشركاء
              </div>
              <h1 className="text-2xl font-black text-[#111214] mb-2">أهلاً بك</h1>
              <p className="text-sm text-[#62666D]">سجّل دخولك بالبريد الإلكتروني وكلمة المرور لمتابعة عمولاتك</p>
            </div>

            {error && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] text-sm rounded-xl px-4 py-3 text-center font-bold mb-6">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="text-xs font-bold text-[#62666D] mb-1.5 block">البريد الإلكتروني</label>
                <input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                  placeholder="email@example.com"
                  dir="ltr"
                  className="w-full h-12 bg-white border border-[#E7E8EA] rounded-xl px-4 text-sm text-[#111214] placeholder-[#9A9DA3] focus:outline-none focus:border-[#C4121A] focus:ring-4 focus:ring-[#C4121A]/10 transition-all text-left"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-[#62666D] mb-1.5 block">كلمة المرور</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                    placeholder="••••••••"
                    dir="ltr"
                    className="w-full h-12 bg-white border border-[#E7E8EA] rounded-xl px-4 pl-11 text-sm text-[#111214] placeholder-[#9A9DA3] focus:outline-none focus:border-[#C4121A] focus:ring-4 focus:ring-[#C4121A]/10 transition-all text-left"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(p => !p)}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#9A9DA3] hover:text-[#62666D] transition-colors"
                    aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  >
                    {showPassword ? <FaEyeSlash /> : <FaEye />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-12 bg-[#C4121A] hover:bg-[#9B0F16] text-white rounded-xl text-sm font-black flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#C4121A]/20 disabled:opacity-60"
              >
                {loading ? <><FaSpinner className="animate-spin" /> جاري التحقق...</> : <>تسجيل الدخول <FaArrowRight className="text-xs" /></>}
              </button>
            </form>
          </div>

          <div className="text-center mt-6">
            <Link href="/" className="text-xs font-bold text-[#9A9DA3] hover:text-[#C4121A] transition-colors">
              العودة إلى الصفحة الرئيسية
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
