'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  FaInstagram,
  FaTiktok,
  FaWhatsapp,
  FaSnapchatGhost,
  FaPhone,
  FaMapMarkerAlt,
  FaClock,
  FaArrowLeft,
  FaChevronDown,
} from 'react-icons/fa';
import { FaXTwitter } from 'react-icons/fa6';
import { usePathname } from 'next/navigation';
import { useContact } from '@/components/ContactProvider';
import { useSiteInfo } from '@/components/SiteInfoProvider';
import { toTelHref, toWaHref } from '@/lib/contact-info';
import type { SocialKey } from '@/lib/site-info';

const quickLinks = [
  { href: '/', label: 'الرئيسية' },
  { href: '/services', label: 'خدماتنا' },
  { href: '/offers', label: 'العروض' },
  { href: '/about', label: 'عن الشركة' },
  { href: '/contact', label: 'تواصل معنا' },
];

const SOCIAL_ICONS: Record<SocialKey, typeof FaInstagram> = {
  x: FaXTwitter,
  instagram: FaInstagram,
  snapchat: FaSnapchatGhost,
  tiktok: FaTiktok,
};

const SOCIAL_ORDER: SocialKey[] = ['x', 'instagram', 'snapchat', 'tiktok'];

export default function Footer({ services = [] }: { services?: { id: string; name: string }[] } = {}) {
  const { phone, whatsapp } = useContact();
  const siteInfo = useSiteInfo();
  const year = new Date().getFullYear();
  const [openLinks, setOpenLinks] = useState(false);
  const [openServices, setOpenServices] = useState(false);

  const pathname = usePathname();
  const enabledSocials = SOCIAL_ORDER
    .map((key) => ({ key, ...siteInfo.socials[key] }))
    .filter((s) => s.enabled && s.url);

  if (pathname.startsWith('/partner-login') || pathname.startsWith('/partner')) return null;

  return (
    <footer className="bg-[#0A0A0B] text-white relative">
      {/* Red accent bar */}
      <div className="h-[3px] bg-gradient-to-l from-[#C4121A] via-[#C4121A] to-[#970E14]" />

      <div className="w-full px-4 sm:px-6 lg:px-8">
        {/* Main Footer */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-x-8 gap-y-5 pt-7 pb-5 sm:pt-10 sm:pb-6 lg:pt-12 lg:pb-7">
          {/* Brand Column */}
          <div className="lg:col-span-1">
            <Link href="/" className="inline-flex items-center mb-3 sm:mb-4" aria-label="عنوان الحماية - الرئيسية">
              <Image src="/hima-logo.png" alt="عنوان الحماية" width={170} height={64} className="h-10 sm:h-16 w-auto object-contain" />
            </Link>
            <p className="text-[#A0A0B8] text-xs sm:text-sm leading-relaxed">
              شركة متخصصة في خدمات حماية السيارات بأعلى معايير الجودة العالمية. نحافظ على قيمة سيارتك ومظهرها.
            </p>
          </div>

          {/* Quick Links */}
          <div>
            <button
              type="button"
              onClick={() => setOpenLinks(v => !v)}
              aria-expanded={openLinks}
              className="md:hidden w-full flex items-center justify-between py-3 text-white font-bold text-[15px] border-b border-white/[0.06]"
            >
              <span>روابط سريعة</span>
              <FaChevronDown className={`text-xs text-[#A0A0B8] transition-transform ${openLinks ? 'rotate-180' : ''}`} />
            </button>
            <h3 className="hidden md:block text-white font-bold text-[15px] mb-4">روابط سريعة</h3>
            <ul className={`${openLinks ? 'block' : 'hidden'} md:block space-y-1 md:space-y-2 pt-2 md:pt-0`}>
              {quickLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-[#A0A0B8] hover:text-[#C4121A] transition-colors text-sm flex items-center gap-2 py-1 group"
                  >
                    <span className="min-w-0 truncate">{link.label}</span>
                    <FaArrowLeft className="text-xs opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200 shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Services */}
          <div>
            <button
              type="button"
              onClick={() => setOpenServices(v => !v)}
              aria-expanded={openServices}
              className="md:hidden w-full flex items-center justify-between py-3 text-white font-bold text-[15px] border-b border-white/[0.06]"
            >
              <span>خدماتنا</span>
              <FaChevronDown className={`text-xs text-[#A0A0B8] transition-transform ${openServices ? 'rotate-180' : ''}`} />
            </button>
            <h3 className="hidden md:block text-white font-bold text-[15px] mb-4">خدماتنا</h3>
            <ul className={`${openServices ? 'block' : 'hidden'} md:block space-y-1 md:space-y-2 pt-2 md:pt-0`}>
              {services.length > 0 ? services.map((service) => (
                <li key={service.id}>
                  <Link
                    href={`/booking?service=${encodeURIComponent(service.id)}`}
                    className="text-[#A0A0B8] hover:text-[#C4121A] transition-colors text-sm flex items-center gap-2 py-1 group"
                  >
                    <span className="min-w-0 truncate">{service.name}</span>
                    <FaArrowLeft className="text-xs opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200 shrink-0" />
                  </Link>
                </li>
              )) : (
                <li>
                  <Link href="/services" className="text-[#A0A0B8] hover:text-[#C4121A] transition-colors text-sm">
                    جميع الخدمات
                  </Link>
                </li>
              )}
            </ul>
          </div>

          {/* Contact Info */}
          <div>
            <h3 className="text-white font-bold text-[15px] mb-3 sm:mb-4">تواصل معنا</h3>
            <div className="rounded-2xl bg-white/[0.03] border border-white/[0.06] p-3.5 sm:p-4 space-y-3">
              <a
                href={toTelHref(phone)}
                className="flex items-center gap-2.5 text-[#A0A0B8] hover:text-white transition-colors group"
              >
                <span className="w-8 h-8 rounded-lg bg-[#C4121A]/[0.12] flex items-center justify-center shrink-0 group-hover:bg-[#C4121A]/25 transition-colors">
                  <FaPhone className="text-[#C4121A] text-xs" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs text-[#6B6B80]">الهاتف</span>
                  <span className="block text-sm font-bold" dir="ltr">{phone}</span>
                </span>
              </a>

              <div className="h-px bg-white/[0.06]" />

              <div className="flex items-start gap-2.5 text-[#A0A0B8]">
                <span className="w-8 h-8 rounded-lg bg-[#C4121A]/[0.12] flex items-center justify-center shrink-0 mt-0.5">
                  <FaMapMarkerAlt className="text-[#C4121A] text-xs" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-[#6B6B80] mb-1.5">{siteInfo.branches.length > 1 ? 'الفروع' : 'الموقع'}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {siteInfo.branches.map((b, i) => (
                      b.mapsUrl ? (
                        <a
                          key={`${b.name}-${i}`}
                          href={b.mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`افتح ${b.name} على الخريطة`}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.05] hover:bg-[#C4121A]/20 px-2.5 py-2 sm:py-1.5 text-xs sm:text-sm font-semibold text-[#A0A0B8] hover:text-white transition-colors"
                        >
                          <FaMapMarkerAlt className="text-[#C4121A] text-xs shrink-0" />
                          <span>{b.name}</span>
                        </a>
                      ) : (
                        <span key={`${b.name}-${i}`} className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.05] px-2.5 py-2 sm:py-1.5 text-xs sm:text-sm font-semibold text-[#A0A0B8]">
                          <span className="w-1 h-1 rounded-full bg-white/30 shrink-0" />
                          {b.name}
                        </span>
                      )
                    ))}
                  </div>
                </div>
              </div>

              <div className="h-px bg-white/[0.06]" />

              <div className="flex items-center gap-2.5 text-[#A0A0B8]">
                <span className="w-8 h-8 rounded-lg bg-[#C4121A]/[0.12] flex items-center justify-center shrink-0">
                  <FaClock className="text-[#C4121A] text-xs" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-[#6B6B80]">ساعات العمل</p>
                  <p className="text-sm font-bold">{siteInfo.workingHours}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Social channels */}
        <div className="border-t border-white/[0.06] py-4 sm:py-5 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs sm:text-sm font-bold text-[#A0A0B8]">تابعنا على</p>
          <div className="flex items-center gap-2.5 flex-wrap justify-center">
            {enabledSocials.map((social) => {
              const Icon = SOCIAL_ICONS[social.key];
              return (
                <a
                  key={social.key}
                  href={social.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={social.key}
                  className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-white/[0.05] hover:bg-[#C4121A]/20 flex items-center justify-center text-[#A0A0B8] hover:text-[#C4121A] transition-all duration-200"
                >
                  <Icon className="text-sm" />
                </a>
              );
            })}
            <a
              href={toWaHref(whatsapp)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="WhatsApp"
              className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-white/[0.05] hover:bg-[#25D366]/15 flex items-center justify-center text-[#A0A0B8] hover:text-[#25D366] transition-all duration-200"
            >
              <FaWhatsapp className="text-sm" />
            </a>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="border-t border-white/[0.06] py-4 sm:py-3 flex flex-col sm:flex-row items-center justify-between gap-2 sm:gap-3">
          <p className="text-[#6B6B80] text-xs sm:text-sm text-center">
            &copy; {year} عنوان الحماية · جميع الحقوق محفوظة
          </p>
          <div className="flex items-center gap-5">
            <Link href="/privacy" className="text-[#6B6B80] hover:text-[#A0A0B8] text-xs sm:text-sm transition-colors py-2 sm:py-1.5">
              سياسة الخصوصية
            </Link>
            <Link href="/terms" className="text-[#6B6B80] hover:text-[#A0A0B8] text-xs sm:text-sm transition-colors py-2 sm:py-1.5">
              الشروط والأحكام
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
