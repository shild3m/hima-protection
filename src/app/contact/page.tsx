'use client';

import { FaPhone, FaEnvelope, FaWhatsapp, FaClock, FaMapMarkerAlt, FaInstagram, FaSnapchatGhost } from 'react-icons/fa';
import { useContact } from '@/components/ContactProvider';
import { toTelHref, toWaHref } from '@/lib/contact-info';

export default function ContactPage() {
  const { phone, whatsapp } = useContact();

  return (
    <div className="min-h-screen bg-[#0A0A0B]">
      <main className="pt-24 pb-16">
        <section className="section">
          <div className="container">
            <div className="section-header">
              <p className="section-label">تواصل معنا</p>
              <h1 className="section-title">نحن هنا <span className="text-[#C4121A]">لمساعدتك</span></h1>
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
                  <div className="space-y-4">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 bg-[#1A1B1E] rounded-lg flex items-center justify-center shrink-0">
                        <FaClock className="text-[#6B6B80]" />
                      </div>
                      <div>
                        <p className="text-[#6B6B80] text-sm">ساعات العمل</p>
                        <p className="font-bold text-sm">9 صباحاً — 11 مساءً</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 bg-[#1A1B1E] rounded-lg flex items-center justify-center shrink-0">
                        <FaMapMarkerAlt className="text-[#6B6B80]" />
                      </div>
                      <div>
                        <p className="text-[#6B6B80] text-sm">الموقع</p>
                        <p className="font-bold text-sm">الرياض، المملكة العربية السعودية</p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card p-8">
                  <h2 className="text-xl font-bold mb-6">تابعنا</h2>
                  <div className="flex gap-3">
                    {[FaInstagram, FaSnapchatGhost].map((Icon, i) => (
                      <a key={i} href="#" className="w-11 h-11 bg-[#1A1B1E] rounded-xl flex items-center justify-center hover:bg-[#252629] transition-colors text-[#A0A0B8] hover:text-white">
                        <Icon className="text-lg" />
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
