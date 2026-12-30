"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FaClock, FaArrowLeft, FaCalendarCheck, FaCheckCircle } from "react-icons/fa";
import { formatPrice, formatDuration } from "@/lib/service-utils";
import type { Service } from "@/lib/service-utils";
import { getServiceIcon } from "@/lib/service-icons";

export function ServiceCard({ service }: { service: Service }) {
  const [open, setOpen] = useState(false);
  const [imgError, setImgError] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  // If the image already failed before hydration, onError never fires — check on mount.
  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth === 0) setImgError(true);
  }, [service.image_url]);

  const price = formatPrice(service.base_price);
  const duration = formatDuration(service.duration_minutes);
  const Icon = getServiceIcon(service.icon_key);

  const fullDescription = service.description || service.short_description || "";
  const showImage = Boolean(service.image_url) && !imgError;

  return (
    <div className="group card-hover p-5 sm:p-7 flex flex-col">
      {showImage ? (
        <div className="relative z-10 -mx-5 -mt-5 mb-5 sm:-mx-7 sm:-mt-7 overflow-hidden rounded-t-[15px] bg-[#1A1B1E]">
          <div className="relative aspect-[3/2]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={service.image_url!}
              alt={service.name}
              loading="lazy"
              decoding="async"
              onError={() => setImgError(true)}
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.06]"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
          </div>
        </div>
      ) : (
        <div className="w-12 h-12 bg-[#C4121A]/10 rounded-xl flex items-center justify-center mb-5 group-hover:bg-[#C4121A]/20 transition-colors">
          <Icon className="text-[#C4121A] text-xl" />
        </div>
      )}
      <h3 className="text-lg font-bold mb-2">{service.name}</h3>
      <p className="text-[#A0A0B8] text-sm mb-4 leading-relaxed">
        {service.short_description || service.description}
      </p>

      <div className="flex items-center justify-between mb-4">
        {price ? (
          <span className="text-[#C4121A] font-bold text-xl">{price}</span>
        ) : (
          <span className="text-[#6B6B80] text-sm">اتصل للاستفسار</span>
        )}
        {duration && (
          <span className="text-[#6B6B80] text-sm flex items-center gap-1">
            <FaClock className="text-xs" />
            {duration}
          </span>
        )}
      </div>

      <div className="mt-auto flex items-center justify-between gap-3">
        <Link
          href={`/booking?service=${service.id}`}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C4121A] text-white text-sm font-bold rounded-xl hover:bg-red-700 transition"
        >
          <FaCalendarCheck className="text-xs" />
          احجز الخدمة
        </Link>
        {fullDescription && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="inline-flex items-center gap-1.5 text-[#C4121A] text-sm font-semibold transition-all group-hover:gap-2.5 cursor-pointer"
          >
            <span>{open ? "إخفاء التفاصيل" : "التفاصيل"}</span>
            <FaArrowLeft
              className={`text-xs transition-transform duration-300 ${open ? "rotate-90" : ""}`}
            />
          </button>
        )}
      </div>

      {open && (
        <div className="mt-4 pt-5 border-t border-[#2A2B2F] animate-fadeIn">
          <div className="flex items-center gap-2 mb-4">
            <span className="w-8 h-0.5 bg-[#C4121A] rounded-full" />
            <span className="text-[#6B6B80] text-xs font-semibold tracking-wide">
              عن الخدمة
            </span>
          </div>

          <div className="space-y-2.5">
            {service.description ? (
              service.description
                .split("\n")
                .filter(Boolean)
                .map((line, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-3 rounded-xl bg-white/[0.03] border border-white/[0.05] px-3.5 py-2.5"
                  >
                    <span className="shrink-0 mt-0.5 w-5 h-5 rounded-full bg-[#C4121A]/15 flex items-center justify-center">
                      <FaCheckCircle className="text-[#C4121A] text-xs" />
                    </span>
                    <p className="text-[#A0A0B8] text-sm leading-6">{line}</p>
                  </div>
                ))
            ) : (
              <div className="flex items-start gap-3 rounded-xl bg-white/[0.03] border border-white/[0.05] px-3.5 py-2.5">
                <span className="shrink-0 mt-0.5 w-5 h-5 rounded-full bg-[#C4121A]/15 flex items-center justify-center">
                  <FaCheckCircle className="text-[#C4121A] text-[10px]" />
                </span>
                <p className="text-[#A0A0B8] text-sm leading-6">
                  {service.short_description}
                </p>
              </div>
            )}
          </div>

          <Link
            href={`/booking?service=${service.id}`}
            className="mt-5 w-full inline-flex items-center justify-center gap-2 px-5 py-3 bg-gradient-to-l from-[#C4121A] to-red-700 text-white text-sm font-bold rounded-xl hover:opacity-90 transition"
          >
            <FaCalendarCheck className="text-xs" />
            احجز هذه الخدمة الآن
          </Link>
        </div>
      )}
    </div>
  );
}