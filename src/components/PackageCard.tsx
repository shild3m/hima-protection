"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FaCalendarCheck, FaCheck, FaCrown, FaShieldAlt, FaTimes } from "react-icons/fa";
import { getServiceIcon } from "@/lib/service-icons";
import { getPackageFeatures, isPopularPackage } from "@/lib/package-utils";
import { formatDuration } from "@/lib/service-utils";
import type { Service } from "@/lib/service-utils";

interface PackageCardProps {
  pkg: Service;
  className?: string;
  style?: React.CSSProperties;
}

export function PackageCard({ pkg, className = "", style }: PackageCardProps) {
  const Icon = getServiceIcon(pkg.icon_key);
  const popular = isPopularPackage(pkg);
  const features = getPackageFeatures(pkg.description);
  const price = Number(pkg.base_price) || 0;
  const warranty = pkg.name.match(/ضمان\s*\d+\s*سنوات/)?.[0] || null;
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(false);
  const previewCount = 3;

  useEffect(() => {
    if (!zoom) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setZoom(false) };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoom]);

  const popularBadge = (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-l from-[#E11D2E] to-[#B91C1C] text-white text-xs font-black px-3.5 py-2 border border-white/30 shadow-lg shadow-[#C4121A]/50">
      <FaCrown className="text-xs" />
      الأكثر طلباً
    </span>
  );

  const warrantyBadge = warranty ? (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#0A0A0B]/85 backdrop-blur-sm border border-white/15 border-r-2 border-r-[#C4121A] px-2 py-0.5 text-xs font-bold text-white/95 shadow-md">
      <FaShieldAlt className="text-[#C4121A] text-sm" />
      {warranty}
    </span>
  ) : null;

  return (
    <div
      className={`card card-hover group flex flex-col overflow-hidden ${
        popular ? "border-[#C4121A]/70 ring-1 ring-[#C4121A]/30 lg:-translate-y-1 shadow-[0_0_40px_rgba(196,18,26,0.18)]" : ""
      } ${className}`}
      style={style}
    >
      {/* Framed 16:9 image (1600x900), no forced cropping */}
      <div className="p-2 sm:p-2.5 bg-[#0A0A0B] border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => setZoom(true)}
          disabled={!pkg.image_url}
          aria-label={`تكبير صورة ${pkg.name}`}
          className="relative block w-full aspect-video overflow-hidden rounded-xl border border-white/[0.16] bg-[#111214] shadow-inner text-left cursor-zoom-in focus-visible:outline-2 focus-visible:outline-[#C4121A]"
        >
          {pkg.image_url ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={pkg.image_url}
                alt={pkg.name}
                className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#111214]/80 via-transparent to-[#0A0A0B]/25" />
              {warrantyBadge && (
                <div className="absolute bottom-2 left-2 sm:bottom-2.5 sm:left-2.5">{warrantyBadge}</div>
              )}
            </>
          ) : (
            <div
              className={`w-full h-full flex items-center justify-center ${
                popular
                  ? "bg-gradient-to-br from-[#C4121A]/25 via-[#C4121A]/10 to-[#111214]"
                  : "bg-gradient-to-br from-white/[0.06] via-white/[0.02] to-[#111214]"
              }`}
            >
              <Icon className={`text-5xl ${popular ? "text-[#C4121A]" : "text-white/25"}`} />
            </div>
          )}

          {/* Popular badge pinned at top of the framed image */}
          {popular && (
            <div className="absolute top-2.5 right-2.5 pointer-events-none sm:top-3 sm:right-3">
              {popularBadge}
            </div>
          )}
        </button>
      </div>

      {/* Header */}
      <div className="text-center px-4 pt-4 pb-3 sm:px-6 sm:pt-6 sm:pb-5">
        <h3 className="text-base sm:text-lg font-black leading-snug mb-1.5 sm:mb-2">{pkg.name}</h3>
        {pkg.short_description && (
          <p className="text-white/45 text-xs leading-relaxed line-clamp-2 sm:line-clamp-none">{pkg.short_description}</p>
        )}
        {(price > 0 || pkg.duration_minutes) && (
          <div className="mt-3 sm:mt-4 inline-flex items-center justify-center gap-3 px-4 py-1.5 sm:py-2 rounded-xl bg-white/[0.03] border border-white/[0.06] text-sm">
            {price > 0 && (
              <span className="text-[#C4121A] font-black text-lg">
                {price.toLocaleString("en-GB")} ر.س
              </span>
            )}
            {price > 0 && pkg.duration_minutes ? (
              <span className="w-1 h-1 rounded-full bg-white/20" />
            ) : null}
            {pkg.duration_minutes ? (
              <span className="text-white/45 font-bold">{formatDuration(pkg.duration_minutes)}</span>
            ) : null}
          </div>
        )}
      </div>

      {/* Features */}
      {features.length > 0 && (
        <div className="flex-1 border-y border-white/[0.05] px-4 sm:px-6">
          <ul className="divide-y divide-white/[0.05]">
            {features.map((feature, i) => (
              <li
                key={i}
                className={`items-start gap-2.5 sm:gap-3 py-1.5 sm:py-2.5 text-xs sm:text-[13px] ${
                  expanded || i < previewCount ? 'flex' : 'hidden md:flex'
                }`}
              >
                <span
                  className={`w-5 h-5 rounded-full flex items-center justify-center mt-0.5 shrink-0 ${
                    popular
                      ? "bg-[#C4121A]/15 border border-[#C4121A]/30"
                      : "bg-white/[0.04] border border-white/[0.08]"
                  }`}
                >
                  <FaCheck className="text-[#C4121A] text-xs" />
                </span>
                <span className="text-white/60 leading-relaxed">{feature}</span>
              </li>
            ))}
          </ul>
          {features.length > previewCount && (
            <button
              type="button"
              onClick={() => setExpanded(v => !v)}
              aria-expanded={expanded}
              className="w-full py-2.5 text-xs font-bold text-[#C4121A] hover:text-white transition-colors md:hidden"
            >
              {expanded ? 'إخفاء المزايا' : `عرض جميع المزايا (${features.length})`}
            </button>
          )}
        </div>
      )}

      {/* CTA */}
      <div className="px-4 py-3 sm:px-6 sm:py-5 mt-auto">
        <Link
          href="/booking"
          className={`inline-flex items-center justify-center gap-2 w-full py-2.5 sm:py-3.5 rounded-xl font-bold text-sm transition-all duration-300 ${
            popular ? "btn-primary" : "btn-secondary"
          }`}
        >
          <FaCalendarCheck className="text-sm" />
          احجز الآن
        </Link>
      </div>

      {/* Full-image lightbox */}
      {zoom && pkg.image_url && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/90 backdrop-blur-sm p-2 sm:p-4 animate-[fade-in_.18s_ease]"
          onClick={() => setZoom(false)}
          role="dialog"
          aria-modal="true"
          aria-label={`صورة ${pkg.name}`}
        >
          <button
            type="button"
            onClick={() => setZoom(false)}
            aria-label="إغلاق"
            className="absolute top-3 left-3 sm:top-4 sm:left-4 w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 flex items-center justify-center text-white transition-colors"
          >
            <FaTimes className="text-base" />
          </button>
          <div
            className="max-w-4xl w-full flex flex-col items-center gap-3 sm:gap-4"
            onClick={e => e.stopPropagation()}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pkg.image_url}
              alt={pkg.name}
              className="block max-h-[78vh] w-auto max-w-full object-contain rounded-2xl border border-white/20 shadow-2xl"
            />
            <div className="flex items-center gap-2.5 flex-wrap justify-center text-center">
              {popular && popularBadge}
              <h3 className="text-white font-black text-base sm:text-lg">{pkg.name}</h3>
              {warrantyBadge}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
