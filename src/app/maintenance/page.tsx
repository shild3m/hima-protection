import type { Metadata } from 'next'
import Link from 'next/link'
import { FaTools, FaWhatsapp, FaPhoneAlt, FaUserShield } from 'react-icons/fa'
import { getSiteStatus } from '@/lib/site-status'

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

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-[#0A0A0B]">
      <div className="min-h-full flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-lg text-center">
          <div className="mx-auto mb-7 w-20 h-20 rounded-3xl bg-[#111214] border border-[#C4121A]/30 shadow-[0_0_60px_rgba(196,18,26,0.15)] flex items-center justify-center">
            <FaTools className="text-[#C4121A] text-3xl animate-pulse" />
          </div>

          <p className="text-[10px] font-black tracking-[0.35em] text-[#C4121A] mb-4" dir="ltr">
            UNDER MAINTENANCE
          </p>

          <h1 className="text-3xl sm:text-4xl font-black text-white mb-4">
            الموقع تحت الصيانة
          </h1>

          <p className="text-[#A0A0B8] text-sm sm:text-base leading-8 mb-8 whitespace-pre-wrap">
            {maintenanceMessage}
          </p>

          <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-5 mb-8">
            <p className="text-xs text-[#6B6B80] mb-4 font-bold">للاستفسار أو الحجز الهاتفي</p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <a
                href="https://wa.me/966500000000"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 text-[#10B981] text-sm font-bold hover:bg-[#10B981]/20 transition-colors"
              >
                <FaWhatsapp className="text-base" />
                واتساب
              </a>
              <a
                href="tel:+966500000000"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white/[0.04] border border-white/[0.08] text-white text-sm font-bold hover:bg-white/[0.08] transition-colors"
                dir="ltr"
              >
                <FaPhoneAlt className="text-sm" />
                +966 50 000 0000
              </a>
            </div>
          </div>

          <div className="flex items-center justify-center gap-6 text-[11px] text-[#3A3A44]">
            <span>© {new Date().getFullYear()} عنوان الحماية</span>
            <Link
              href="/staff-login"
              className="inline-flex items-center gap-1.5 text-[#6B6B80] hover:text-[#A0A0B8] transition-colors"
            >
              <FaUserShield className="text-[10px]" />
              دخول الإدارة
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
