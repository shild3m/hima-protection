'use client'

import Link from "next/link";
import { FaWhatsapp, FaTag, FaArrowLeft, FaBell } from "react-icons/fa";
import { useContact } from "@/components/ContactProvider";
import { toWaHref } from "@/lib/contact-info";
import type { OfferWithService } from "@/lib/types";
import DateDisplay from '@/components/ui/DateDisplay'

const OFFER_TYPE_LABELS: Record<string, string> = {
  fixed_discount: "خصم ثابت",
  percentage_discount: "خصم نسبة",
  free_service: "خدمة مجانية",
  special_price: "سعر خاص",
};

function formatOfferValue(offer: OfferWithService): string {
  if (offer.value === null || offer.value === undefined) return "";
  switch (offer.offer_type) {
    case "fixed_discount":
      return `${offer.value.toLocaleString("en-GB")} ر.س`;
    case "percentage_discount":
      return `${offer.value}%`;
    case "special_price":
      return `${offer.value.toLocaleString("en-GB")} ر.س`;
    default:
      return "";
  }
}

function getOfferTag(offer: OfferWithService): string {
  return OFFER_TYPE_LABELS[offer.offer_type] || "عرض";
}

export default function OffersContent({ offers }: { offers: OfferWithService[] }) {
  const { whatsapp } = useContact();
  return (
    <div className="min-h-screen bg-[#0A0A0B] text-white">
      <main className="pt-24 pb-16">
        {/* Hero */}
        <section className="section-sm relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[720px] h-[320px] rounded-full bg-[#C4121A]/12 blur-[110px]" />
            <div className="absolute top-10 right-[10%] w-[220px] h-[220px] rounded-full bg-[#C4121A]/10 blur-[80px]" />
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#C4121A]/40 to-transparent" />
          </div>
          <div className="container relative">
            <div className="section-header">
              <p className="section-label">العروض</p>
              <h1 className="section-title">عروض خاصة <span className="text-[#C4121A] [text-shadow:0_0_28px_rgba(196,18,26,0.45)]">وحصرية</span></h1>
              <p className="section-desc">استمتع بعروضنا الحصرية على خدمات الحماية المتميزة</p>
            </div>

            {offers.length > 0 && (
              <div className="gradient-red rounded-2xl border border-[#C4121A]/30 p-6 mb-12 max-w-3xl mx-auto">
                <div className="flex flex-col sm:flex-row items-center justify-center gap-4 text-center">
                  <div className="w-10 h-10 bg-[#C4121A]/20 rounded-lg flex items-center justify-center">
                    <FaTag className="text-[#C4121A] text-xl" />
                  </div>
                  <p className="text-lg font-semibold">
                    {`${offers.length} ${offers.length === 1 ? 'عرض متاح' : 'عروض متاحة'} حالياً`}
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Offers Grid */}
        <section className="section-sm">
          <div className="container">
            {offers.length === 0 ? (
              <div className="card max-w-xl mx-auto px-6 py-10 sm:px-10 sm:py-12 text-center relative overflow-hidden">
                <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[320px] h-[160px] rounded-full bg-[#C4121A]/[0.12] blur-[60px]" />
                <div className="relative">
                  <div className="w-16 h-16 rounded-2xl bg-[#C4121A]/10 border border-[#C4121A]/30 flex items-center justify-center mx-auto mb-5">
                    <FaBell className="text-[#C4121A] text-2xl" />
                  </div>
                  <h3 className="text-xl sm:text-2xl font-black mb-3">لا توجد عروض فعّالة حالياً</h3>
                  <p className="text-[#A0A0B8] text-sm sm:text-base leading-relaxed max-w-md mx-auto mb-7">
                    نجهّز لكم عروضاً جديدة قريباً. تابعوا الصفحة للاطلاع على آخر العروض، أو تواصلوا معنا للاستفسار عن العروض المتاحة.
                  </p>
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                    <a
                      href={toWaHref(whatsapp)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#20BD5A] text-white font-bold py-3 px-6 rounded-xl transition-colors"
                    >
                      <FaWhatsapp className="text-base" />
                      <span>استفسر عبر واتساب</span>
                    </a>
                    <Link
                      href="/services"
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 btn-secondary py-3 px-6 rounded-xl font-bold text-sm transition-all"
                    >
                      <span>تصفّح خدماتنا</span>
                      <FaArrowLeft className="text-sm" />
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                {offers.map((offer) => (
                  <div
                    key={offer.id}
                    className="card p-8 relative overflow-hidden group hover:border-[#C4121A]/30 transition-all"
                  >
                    <span className="absolute top-4 left-4 bg-[#C4121A] text-white text-xs font-bold px-3 py-1 rounded-full">
                      {getOfferTag(offer)}
                    </span>
                    <div className="text-center mb-6">
                      {offer.value !== null && offer.value !== undefined && (
                        <span className="text-5xl font-bold text-[#C4121A]">
                          {formatOfferValue(offer)}
                        </span>
                      )}
                      {offer.offer_type === "free_service" && (
                        <span className="text-5xl font-bold text-[#C4121A]">مجاني</span>
                      )}
                      <p className="text-[#6B6B80] text-sm mt-1">
                        {offer.offer_type === "percentage_discount" ? "خصم" : ""}
                      </p>
                    </div>
                    <h3 className="text-xl font-bold mb-3 text-center">{offer.title}</h3>
                    {offer.description && (
                      <p className="text-[#A0A0B8] text-sm mb-6 leading-relaxed text-center">
                        {offer.description}
                      </p>
                    )}
                    {offer.service && (
                      <div className="text-center mb-4">
                        <span className="text-xs text-[#6B6B80]">الخدمة: </span>
                        <span className="text-xs text-[#A0A0B8]">{offer.service.name}</span>
                      </div>
                    )}
                    {offer.start_date && offer.end_date && (
                      <div className="text-center mb-4 text-xs text-[#6B6B80]">
                        من <DateDisplay date={offer.start_date} /> إلى{" "}
                        <DateDisplay date={offer.end_date} />
                      </div>
                    )}
                    <a
                      href={toWaHref(whatsapp)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#20BD5A] text-white font-bold py-3 rounded-xl transition-colors"
                    >
                      <FaWhatsapp className="text-lg" />
                      <span>اطلب عبر واتساب</span>
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* CTA */}
        {offers.length > 0 && (
        <section className="section">
          <div className="container-narrow">
            <div className="card p-10 text-center">
              <h2 className="text-2xl font-bold mb-3">لم تجد العرض المناسب؟</h2>
              <p className="text-[#A0A0B8] mb-6">
                تواصل معنا عبر واتساب وسنقدم لك عرضاً مخصصاً يناسب احتياجاتك وميزانيتك
              </p>
              <a
                href={toWaHref(whatsapp)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 bg-[#25D366] hover:bg-[#20BD5A] text-white font-bold py-4 px-8 rounded-xl transition-colors"
              >
                <FaWhatsapp className="text-lg" />
                <span>تواصل معنا</span>
              </a>
            </div>
          </div>
        </section>
        )}
      </main>
    </div>
  );
}
