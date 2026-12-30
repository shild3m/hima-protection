"use client";

import { useState } from "react";
import Link from "next/link";
import { FaCalendarCheck, FaCheck, FaCrown } from "react-icons/fa";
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
  const previewCount = 3;

  return (
    <div
      className={`card card-hover group flex flex-col overflow-hidden ${
        popular ? "border-[#C4121A]/50 lg:-translate-y-1 shadow-[0_0_40px_rgba(196,18,26,0.16)]" : ""
      } ${className}`}
      style={style}
    >
      {/* Image at its exact 16:9 aspect (1600x900), no forced cropping */}
      <div className="relative aspect-video w-full overflow-hidden border-b border-white/[0.06] bg-[#0A0A0B]">
        {pkg.image_url ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={pkg.image_url}
              alt={pkg.name}
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-[1.04]"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#111214]/80 via-transparent to-[#0A0A0B]/30" />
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

        {/* Badges pinned inside the image so nothing gets clipped */}
        <div className="absolute top-3.5 right-3.5 left-3.5 flex items-center justify-between gap-2">
          {popular ? (
            <span className="badge-primary text-[11px] px-3 py-1.5 shadow-lg shadow-[#C4121A]/25 inline-flex items-center gap-1.5">
              <FaCrown className="text-xs" />
              الأكثر طلباً
            </span>
          ) : (
            <span />
          )}
          {warranty && (
            <span className="text-[11px] font-bold px-3 py-1.5 rounded-lg bg-[#0A0A0B]/70 backdrop-blur-sm border border-white/15 text-white/85">
              {warranty}
            </span>
          )}
        </div>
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
    </div>
  );
}
