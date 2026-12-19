'use client';

import { FaPhone, FaEnvelope, FaWhatsapp, FaClock, FaMapMarkerAlt, FaInstagram, FaSnapchatGhost, FaTiktok, FaYoutube, FaExternalLinkAlt } from 'react-icons/fa';
import { FaXTwitter } from 'react-icons/fa6';
import { useContact } from '@/components/ContactProvider';
import { useSiteInfo } from '@/components/SiteInfoProvider';
import { toTelHref, toWaHref } from '@/lib/contact-info';
import type { SocialKey } from '@/lib/site-info';

const SOCIAL_ICONS: Record<SocialKey, typeof FaInstagram> = {
  x: FaXTwitter,
  instagram: FaInstagram,
  youtube: FaYoutube,
  snapchat: FaSnapchatGhost,
  tiktok: FaTiktok,
};

const SOCIAL_ORDER: SocialKey[] = ['x', 'instagram', 'youtube', 'snapchat', 'tiktok'];

export default function ContactPage() {
  const { phone, whatsapp } = useContact();
  const siteInfo = useSiteInfo();

  const enabledSocials = SOCIAL_ORDER
    .map((key) => ({ key, ...siteInfo.socials[key] }))
    .filter((s) => s.enabled && s.url);

  return (
    <div className="min-h-screen bg-[#0A0A0B]">
      <main className="pt-24 pb-16">
        <section className="section relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[720px] h-[320px] rounded-full bg-[#C4121A]/12 blur-[110px]" />
            <div className="absolute top-10 right-[10%] w-[220px] h-[220px] rounded-full bg-[#C4121A]/10 blur-[80px]" />
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#C4121A]/40 to-transparent" />
          </div>
          <div className="container relative">
            <div className="section-header">
              <p className="section-label">تواصل معنا</p>
              <h1 className="section-title">نحن هنا <span className="text-[#C4121A] [text-shadow:0_0_28px_rgba(196,18,26,0.45)]">لمساعدتك</span></h1>
              <p className="section-desc">للاستفسار أو حجز موعد، تواصل معنا عبر القنوات التالية</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 max-w-5xl mx-auto">
              <div className="card p-8">
                <h2 className="text-xl font-bold mb-6">قنوات التواصل</h2>
                <div className="space-y-4">
                  <a href={toWaHref(whatsapp)} target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-4 bg-[#1A1B1E] rounded-xl p-4 hover:bg-[#252629] transition-colors">
                    <div className="w-12 h-12 bg-[#25D366]/10 rounded-lg flex items-center justify-center shrink-0">
                      <FaWhatsapp className="text-[#25D366] text-xl" />
                    </div>
                    <div>
                      <p className="font-bold text-sm">واتساب</p>
                      <p className="text-[#A0A0B8] text-sm" dir="ltr">{phone}</p>
                    </div>
                  </a>
                  <a href={toTelHref(phone)}
                    className="flex items-center gap-4 bg-[#1A1B1E] rounded-xl p-4 hover:bg-[#252629] transition-colors">
                    <div className="w-12 h-12 bg-[#C4121A]/10 rounded-lg flex items-center justify-center shrink-0">
                      <FaPhone className="text-[#C4121A] text-xl" />
                    </div>
                    <div>
                      <p className="font-bold text-sm">الهاتف</p>
                      <p className="text-[#A0A0B8] text-sm" dir="ltr">{phone}</p>
                    </div>
                  </a>
                  <a href="mailto:info@himaprotection.com"
                    className="flex items-center gap-4 bg-[#1A1B1E] rounded-xl p-4 hover:bg-[#252629] transition-colors">
                    <div className="w-12 h-12 bg-[#C4121A]/10 rounded-lg flex items-center justify-center shrink-0">
                      <FaEnvelope className="text-[#C4121A] text-xl" />
                    </div>
                    <div>
                      <p className="font-bold text-sm">البريد الإلكتروني</p>
                      <p className="text-[#A0A0B8] text-sm">info@himaprotection.com</p>
                    </div>
                  </a>
                </div>
              </div>

              <div className="space-y-5">
                <div className="card p-8">
                  <h2 className="text-xl font-bold mb-6">معلومات أخرى</h2>
                  <div className="space-y-5">
                    <div className="flex items-start gap-4">
                      <div className="w-10 h-10 bg-[#1A1B1E] rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                        <FaClock className="text-[#6B6B80]" />
                      </div>
                      <div>
                        <p className="text-[#6B6B80] text-sm">ساعات العمل</p>
                        <p className="font-bold text-sm mt-0.5">{siteInfo.workingHours}</p>
                      </div>
                    </div>

                    <div className="flex items-start gap-4">
                      <div className="w-10 h-10 bg-[#1A1B1E] rounded-lg flex items-center justify-center shrink-0 mt-0.5">
                        <FaMapMarkerAlt className="text-[#6B6B80]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[#6B6B80] text-sm mb-3">{siteInfo.branches.length > 1 ? 'الفروع' : 'الموقع'}</p>
                        <div className="flex flex-col gap-2.5">
                          {siteInfo.branches.map((b, i) => (
                            b.mapsUrl ? (
                              <a
                                key={`${b.name}-${i}`}
                                href={b.mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="group flex items-center justify-between gap-3 rounded-xl bg-[#1A1B1E] border border-white/[0.05] px-4 py-3 hover:border-[#C4121A]/30 hover:bg-[#1F2023] transition-all"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span className="w-8 h-8 rounded-lg bg-[#C4121A]/10 flex items-center justify-center shrink-0">
                                    <FaMapMarkerAlt className="text-[#C4121A] text-xs" />
                                  </span>
                                  <span className="font-bold text-sm text-white truncate">{b.name}</span>
                                </div>
                                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#A0A0B8] group-hover:text-white shrink-0">
                                  <span>فتح الخريطة</span>
                                  <FaExternalLinkAlt className="text-[10px]" />
                                </span>
                              </a>
                            ) : (
                              <div key={`${b.name}-${i}`} className="flex items-center gap-3 rounded-xl bg-[#1A1B1E] border border-white/[0.05] px-4 py-3">
                                <span className="w-8 h-8 rounded-lg bg-white/[0.04] flex items-center justify-center shrink-0">
                                  <FaMapMarkerAlt className="text-[#6B6B80] text-xs" />
                                </span>
                                <span className="font-bold text-sm text-white">{b.name}</span>
                              </div>
                            )
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card p-8">
                  <h2 className="text-xl font-bold mb-6">تابعنا</h2>
                  {enabledSocials.length > 0 ? (
                    <div className="flex gap-3 flex-wrap">
                      {enabledSocials.map((social) => {
                        const Icon = SOCIAL_ICONS[social.key];
                        return (
                          <a
                            key={social.key}
                            href={social.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={social.key}
                            className="w-11 h-11 bg-[#1A1B1E] rounded-xl flex items-center justify-center hover:bg-[#252629] transition-colors text-[#A0A0B8] hover:text-white"
                          >
                            <Icon className="text-lg" />
                          </a>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[#6B6B80] text-sm">سيتم إضافة روابط التواصل قريبًا.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
