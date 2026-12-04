import type { Metadata } from 'next'
import { FaTools, FaWhatsapp, FaPhoneAlt } from 'react-icons/fa'
import { getSiteStatus } from '@/lib/site-status'
import { getContactInfo, toTelHref, toWaHref } from '@/lib/contact-info'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'الموقع تحت الصيانة | عنوان الحماية',
  description: 'نعمل حاليًا على تطوير الموقع — سنعود قريبًا جدًا.',
  robots: { index: false, follow: false },
}

/**
 * Shown to every visitor while maintenance mode is on (the middleware
 * redirects them here). Covers the header/footer with a full-screen overlay so
 * it always looks like a dedicated page. Staff with a live session never see it.
 */
export default async function MaintenancePage() {
  const { maintenanceMessage } = await getSiteStatus()
  const { phone, whatsapp } = await getContactInfo()

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-[#0A0A0B]">
      {/* Background: red glows + a faint grid + vignette */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 right-1/4 w-[34rem] h-[34rem] rounded-full bg-[#C4121A]/[0.13] blur-[130px]" />
        <div className="absolute -bottom-48 left-1/4 w-[30rem] h-[30rem] rounded-full bg-[#7A0F14]/[0.18] blur-[130px]" />
        <div
          className="absolute inset-0 opacity-[0.05]"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.6) 1px, transparent 1px)',
            backgroundSize: '56px 56px',
          }}
        />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_10%,#0A0A0B_78%)]" />
      </div>

      <div className="relative min-h-full flex items-center justify-center px-5 py-14">
        <div className="w-full max-w-xl text-center">
          {/* Brand mark */}
          <div className="relative mx-auto mb-9 w-24 h-24 animate-fade-in">
            <div className="absolute -inset-3 rounded-[2.5rem] border border-[#C4121A]/25 animate-pulse" />
            <div className="absolute inset-0 rounded-[2rem] bg-gradient-to-br from-[#C4121A] to-[#7A0F14] shadow-[0_25px_60px_-18px_rgba(196,18,26,0.75)]" />
            <div className="absolute inset-0 rounded-[2rem] border border-white/10" />
            <FaTools className="absolute inset-0 m-auto text-white text-3xl" />
          </div>

          {/* Live status pill */}
          <div className="animate-fade-in-up inline-flex items-center gap-2 rounded-full border border-[#C4121A]/30 bg-[#C4121A]/10 px-4 py-1.5 mb-7">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full rounded-full bg-[#EF4444] opacity-75 animate-ping" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#EF4444]" />
            </span>
            <span className="text-[11px] font-black text-[#F87171]">جاري العمل على الموقع</span>
          </div>

          <h1
            className="animate-fade-in-up text-4xl sm:text-5xl font-black mb-5 bg-gradient-to-b from-white via-white to-[#7E838D] bg-clip-text text-transparent"
            style={{ animationDelay: '80ms', lineHeight: 1.45 }}
          >
            الموقع تحت الصيانة
          </h1>

          <p
            className="animate-fade-in-up text-[#A0A0B8] text-base sm:text-lg leading-9 max-w-lg mx-auto mb-10 whitespace-pre-wrap"
            style={{ animationDelay: '160ms' }}
          >
            {maintenanceMessage}
          </p>

          {/* Indeterminate progress bar */}
          <div className="animate-fade-in-up mx-auto mb-12 w-56 h-1.5 rounded-full bg-white/[0.06] overflow-hidden" style={{ animationDelay: '240ms' }}>
            <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#C4121A] to-transparent animate-shimmer-slide" />
          </div>

          {/* Contact card */}
          <div
            className="animate-fade-in-up rounded-2xl border border-white/[0.07] bg-white/[0.03] p-5 sm:p-6 max-w-md mx-auto backdrop-blur-sm"
            style={{ animationDelay: '320ms' }}
          >
            <p className="text-xs font-black text-[#6B6B80] mb-4">للدعم والاستفسار</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <a
                href={toWaHref(whatsapp)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 text-[#10B981] text-sm font-bold hover:bg-[#10B981]/20 hover:border-[#10B981]/50 transition-all"
              >
                <FaWhatsapp className="text-lg" />
                واتساب
              </a>
              <a
                href={toTelHref(phone)}
                dir="ltr"
                className="inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white text-sm font-bold hover:bg-white/[0.08] hover:border-white/20 transition-all"
              >
                <FaPhoneAlt className="text-sm" />
                {phone}
              </a>
            </div>
          </div>

          <p className="animate-fade-in text-[11px] text-[#3A3A44] mt-8" style={{ animationDelay: '400ms' }}>
            © {new Date().getFullYear()} عنوان الحماية
          </p>
        </div>
      </div>
    </div>
  )
}
