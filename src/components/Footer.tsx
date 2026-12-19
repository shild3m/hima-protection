'use client';

import Link from 'next/link';
import {
  FaShieldAlt,
  FaInstagram,
  FaTiktok,
  FaWhatsapp,
  FaSnapchatGhost,
  FaYoutube,
  FaPhone,
  FaEnvelope,
  FaMapMarkerAlt,
  FaClock,
  FaArrowLeft,
} from 'react-icons/fa';
import { FaXTwitter } from 'react-icons/fa6';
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

const serviceLinks = [
  { href: '/services/window-tinting', label: 'ظليل السيارات' },
  { href: '/services/ppf', label: 'حماية الطلاء' },
  { href: '/services/nano-ceramic', label: 'نانو سيراميك' },
  { href: '/services/glass-protection', label: 'حماية الزجاج' },
  { href: '/services/full-protection', label: 'الحماية الشاملة' },
];

const SOCIAL_ICONS: Record<SocialKey, typeof FaInstagram> = {
  x: FaXTwitter,
  instagram: FaInstagram,
  youtube: FaYoutube,
  snapchat: FaSnapchatGhost,
  tiktok: FaTiktok,
};

const SOCIAL_ORDER: SocialKey[] = ['x', 'instagram', 'youtube', 'snapchat', 'tiktok'];

export default function Footer() {
  const { phone, whatsapp } = useContact();
  const siteInfo = useSiteInfo();
  const year = new Date().getFullYear();

  const enabledSocials = SOCIAL_ORDER
    .map((key) => ({ key, ...siteInfo.socials[key] }))
    .filter((s) => s.enabled && s.url);

  return (
    <footer className="bg-[#0A0A0B] text-white relative">
      {/* Red accent bar */}
      <div className="h-[3px] bg-gradient-to-l from-[#C4121A] via-[#C4121A] to-[#970E14]" />

      <div className="max-w-[80rem] mx-auto px-4 sm:px-6 lg:px-8">
        {/* Main Footer */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10 lg:gap-12 py-16">
          {/* Brand Column */}
          <div className="lg:col-span-1">
            <Link href="/" className="flex items-center gap-3 text-white font-bold text-xl mb-5">
              <div className="w-11 h-11 bg-[#C4121A] rounded-xl flex items-center justify-center shadow-lg shadow-[#C4121A]/20">
                <FaShieldAlt className="text-white text-xl" />
              </div>
              <span className="font-black tracking-tight">عنوان الحماية</span>
            </Link>
            <p className="text-[#A0A0B8] text-sm leading-relaxed mb-6">
              شركة متخصصة في خدمات حماية السيارات بأعلى معايير الجودة العالمية. نحافظ على قيمة سيارتك ومظهرها.
            </p>
            <div className="flex items-center gap-3 flex-wrap">
              {enabledSocials.map((social) => {
                const Icon = SOCIAL_ICONS[social.key];
                return (
                  <a
                    key={social.key}
                    href={social.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={social.key}
                    className="w-10 h-10 rounded-xl bg-white/[0.05] hover:bg-[#C4121A]/20 flex items-center justify-center text-[#A0A0B8] hover:text-[#C4121A] transition-all duration-200"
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
                className="w-10 h-10 rounded-xl bg-white/[0.05] hover:bg-[#C4121A]/20 flex items-center justify-center text-[#A0A0B8] hover:text-[#C4121A] transition-all duration-200"
              >
                <FaWhatsapp className="text-sm" />
              </a>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="text-white font-bold text-base mb-5">روابط سريعة</h3>
            <ul className="space-y-3">
              {quickLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-[#A0A0B8] hover:text-[#C4121A] transition-colors text-sm flex items-center gap-2 group"
                  >
                    <FaArrowLeft className="text-[10px] opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200" />
                    <span>{link.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Services */}
          <div>
            <h3 className="text-white font-bold text-base mb-5">خدماتنا</h3>
            <ul className="space-y-3">
              {serviceLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-[#A0A0B8] hover:text-[#C4121A] transition-colors text-sm flex items-center gap-2 group"
                  >
                    <FaArrowLeft className="text-[10px] opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200" />
                    <span>{link.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact Info */}
          <div>
            <h3 className="text-white font-bold text-base mb-5">تواصل معنا</h3>
            <ul className="space-y-4">
              <li>
                <a href={toTelHref(phone)} className="flex items-start gap-3 text-[#A0A0B8] hover:text-white transition-colors group">
                  <div className="w-9 h-9 rounded-xl bg-[#C4121A]/[0.08] flex items-center justify-center shrink-0 group-hover:bg-[#C4121A]/20 transition-colors">
                    <FaPhone className="text-[#C4121A] text-xs" />
                  </div>
                  <div>
                    <p className="text-xs text-[#6B6B80] mb-0.5">الهاتف</p>
                    <p className="text-sm font-semibold" dir="ltr">{phone}</p>
                  </div>
                </a>
              </li>
              <li>
                <a href="mailto:info@himaprotection.com" className="flex items-start gap-3 text-[#A0A0B8] hover:text-white transition-colors group">
                  <div className="w-9 h-9 rounded-xl bg-[#C4121A]/[0.08] flex items-center justify-center shrink-0 group-hover:bg-[#C4121A]/20 transition-colors">
                    <FaEnvelope className="text-[#C4121A] text-xs" />
                  </div>
                  <div>
                    <p className="text-xs text-[#6B6B80] mb-0.5">البريد الإلكتروني</p>
                    <p className="text-sm font-semibold">info@himaprotection.com</p>
                  </div>
                </a>
              </li>
              <li>
                <div className="flex items-start gap-3 text-[#A0A0B8]">
                  <div className="w-9 h-9 rounded-xl bg-[#C4121A]/[0.08] flex items-center justify-center shrink-0 mt-0.5">
                    <FaMapMarkerAlt className="text-[#C4121A] text-xs" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-[#6B6B80] mb-2">{siteInfo.branches.length > 1 ? 'الفروع' : 'الموقع'}</p>
                    <div className="flex flex-col gap-2">
                      {siteInfo.branches.map((b, i) => (
                        b.mapsUrl ? (
                          <a
                            key={`${b.name}-${i}`}
                            href={b.mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group flex items-center gap-2 text-sm font-semibold hover:text-white transition-colors"
                          >
                            <span className="w-1.5 h-1.5 rounded-full bg-[#C4121A]/70 shrink-0" />
                            <span className="truncate">{b.name}</span>
                            <FaArrowLeft className="text-[9px] opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all text-[#C4121A] shrink-0" />
                          </a>
                        ) : (
                          <p key={`${b.name}-${i}`} className="flex items-center gap-2 text-sm font-semibold">
                            <span className="w-1.5 h-1.5 rounded-full bg-white/20 shrink-0" />
                            <span>{b.name}</span>
                          </p>
                        )
                      ))}
                    </div>
                  </div>
                </div>
              </li>
              <li>
                <div className="flex items-start gap-3 text-[#A0A0B8]">
                  <div className="w-9 h-9 rounded-xl bg-[#C4121A]/[0.08] flex items-center justify-center shrink-0">
                    <FaClock className="text-[#C4121A] text-xs" />
                  </div>
                  <div>
                    <p className="text-xs text-[#6B6B80] mb-0.5">ساعات العمل</p>
                    <p className="text-sm font-semibold">{siteInfo.workingHours}</p>
                  </div>
                </div>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="border-t border-white/[0.06] py-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p className="text-[#6B6B80] text-xs">
            &copy; {year} عنوان الحماية — جميع الحقوق محفوظة
          </p>
          <div className="flex items-center gap-5">
            <Link href="/privacy" className="text-[#6B6B80] hover:text-[#A0A0B8] text-xs transition-colors">
              سياسة الخصوصية
            </Link>
            <Link href="/terms" className="text-[#6B6B80] hover:text-[#A0A0B8] text-xs transition-colors">
              الشروط والأحكام
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
