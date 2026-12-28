"use client";

import { useState } from "react";
import Link from "next/link";
import { FaBoxOpen, FaCheck, FaWrench, FaCrown } from "react-icons/fa";
import { ServiceCard } from "@/components/ServiceCard";
import { getServiceIcon } from "@/lib/service-icons";
import { getPackageFeatures, isPopularPackage } from "@/lib/package-utils";
import { formatDuration } from "@/lib/service-utils";
import type { Service } from "@/lib/service-utils";

interface ServicesTabsProps {
  services: Service[];
  packages: Service[];
}

export function ServicesTabs({ services, packages }: ServicesTabsProps) {
  const [view, setView] = useState<"services" | "packages">("services");
  const isPackages = view === "packages";
  const items = isPackages ? packages : services;

  return (
    <div className="container">
      {/* Tabs — same style as admin tabs (القواعد والعمولات / التقرير الشهري) */}
      <div className="flex justify-center mb-8">
        <div className="flex flex-wrap items-center gap-1.5 bg-[#F7F7F5] border border-[#E7E8EA] rounded-xl p-1">
          {[
            { key: "services" as const, label: "الخدمات", icon: <FaWrench className="text-[11px]" /> },
            { key: "packages" as const, label: "الباقات", icon: <FaBoxOpen className="text-[11px]" /> },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setView(tab.key)}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1.5 ${
                view === tab.key
                  ? "bg-[#991B1B] text-white shadow-sm"
                  : "text-[#62666D] hover:bg-white hover:text-[#111214]"
              }`}
            >
              {tab.icon}
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {items.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            {isPackages ? <FaCrown className="text-2xl" /> : <FaWrench className="text-2xl" />}
          </div>
          <h3 className="empty-state-title">
            {isPackages ? "لا توجد باقات متاحة حالياً" : "لا توجد خدمات متاحة حالياً"}
          </h3>
          <p className="empty-state-desc">
            {isPackages
              ? "سنعمل على إضافة باقاتنا قريباً. تابعونا للحصول على آخر التحديثات."
              : "سنعمل على إضافة خدماتنا قريباً. تابعونا للحصول على آخر التحديثات."}
          </p>
          <Link href="/contact" className="btn-primary btn-md inline-flex items-center gap-2">
            تواصل معنا
          </Link>
        </div>
      ) : isPackages ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 max-w-5xl mx-auto">
          {items.map((pkg) => {
            const Icon = getServiceIcon(pkg.icon_key);
            const popular = isPopularPackage(pkg);
            const features = getPackageFeatures(pkg.description);
            return (
              <div
                key={pkg.id}
                className={`card p-7 relative ${popular ? "border-[#C4121A]/40 shadow-glow" : ""}`}
              >
                {popular && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 z-10">
                    <span className="badge-primary text-xs px-4 py-1.5 shadow-lg shadow-[#C4121A]/20">
                      الأكثر طلباً
                    </span>
                  </div>
                )}
                {pkg.image_url && (
                  <div className="relative -mx-7 -mt-7 mb-5 h-44 overflow-hidden rounded-t-[15px] border-b border-white/[0.06]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={pkg.image_url} alt={pkg.name} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0B]/70 via-transparent to-transparent" />
                  </div>
                )}
                <div className="text-center mb-6">
                  <div
                    className={`w-14 h-14 rounded-2xl flex items-center justify-center mx-auto mb-4 border ${
                      popular
                        ? "bg-[#C4121A]/[0.1] border-[#C4121A]/[0.2]"
                        : "bg-white/[0.03] border-white/[0.06]"
                    }`}
                  >
                    <Icon className={`text-xl ${popular ? "text-[#C4121A]" : "text-white/40"}`} />
                  </div>
                  <h3 className="text-xl font-black mb-1">{pkg.name}</h3>
                  {pkg.short_description && (
                    <p className="text-white/40 text-sm">{pkg.short_description}</p>
                  )}
                  {(Number(pkg.base_price) > 0 || pkg.duration_minutes) && (
                    <div className="mt-3 flex items-center justify-center gap-3 text-sm">
                      {Number(pkg.base_price) > 0 && (
                        <span className="text-[#C4121A] font-black text-lg">
                          {Number(pkg.base_price).toLocaleString("en-GB")} ر.س
                        </span>
                      )}
                      {Number(pkg.base_price) > 0 && pkg.duration_minutes ? (
                        <span className="w-1 h-1 rounded-full bg-white/20" />
                      ) : null}
                      {pkg.duration_minutes ? (
                        <span className="text-white/40 font-bold">{formatDuration(pkg.duration_minutes)}</span>
                      ) : null}
                    </div>
                  )}
                </div>
                {features.length > 0 && (
                  <ul className="space-y-3 mb-8">
                    {features.map((feature, j) => (
                      <li key={j} className="flex items-start gap-3 text-sm">
                        <div className="w-5 h-5 rounded-full bg-white/[0.04] flex items-center justify-center mt-0.5 shrink-0 border border-white/[0.06]">
                          <FaCheck className="text-[#C4121A] text-[9px]" />
                        </div>
                        <span className="text-white/50">{feature}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <Link
                  href="/booking"
                  className={`block text-center py-3.5 rounded-xl font-bold text-sm transition-all duration-300 ${
                    popular ? "btn-primary w-full" : "btn-secondary w-full"
                  }`}
                >
                  احجز الآن
                </Link>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {items.map((service) => (
            <ServiceCard key={service.id} service={service} />
          ))}
        </div>
      )}
    </div>
  );
}
