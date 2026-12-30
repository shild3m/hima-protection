"use client";

import { useState } from "react";
import Link from "next/link";
import { FaBoxOpen, FaWrench, FaCrown } from "react-icons/fa";
import { ServiceCard } from "@/components/ServiceCard";
import { PackageCard } from "@/components/PackageCard";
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
            { key: "services" as const, label: "الخدمات", icon: <FaWrench className="text-xs" /> },
            { key: "packages" as const, label: "الباقات", icon: <FaBoxOpen className="text-xs" /> },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setView(tab.key)}
              className={`px-4 py-2.5 rounded-lg text-sm font-bold transition-all inline-flex items-center gap-1.5 ${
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
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 max-w-6xl mx-auto items-stretch">
          {items.map((pkg) => (
            <PackageCard key={pkg.id} pkg={pkg} />
          ))}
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
