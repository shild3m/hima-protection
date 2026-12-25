"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import {
  FaHandshake,
  FaSignOutAlt,
  FaMoneyBillWave,
  FaClock,
  FaCheckCircle,
  FaExchangeAlt,
  FaBoxOpen,
  FaSpinner,
  FaSearch,
  FaCalendarAlt,
  FaUserPlus,
  FaUsers,
  FaPhone,
  FaCar,
} from "react-icons/fa";
import SelectList from "@/components/ui/SelectList";
import SaudiPlate from "@/components/ui/SaudiPlate";
import { getMyCommissions, getMyCommissionStats } from "@/app/actions/commission";
import { getMyReferrals } from "@/app/actions/referral";
import type { CommissionStatus, CommissionWithDetails, ReferralStatus, ReferralWithServices } from "@/lib/types";

const STATUS_LABELS: Record<CommissionStatus, string> = {
  pending: "قيد الانتظار",
  approved: "معتمدة",
  paid: "مدفوعة",
  cancelled: "ملغاة",
};

const STATUS_BADGE: Record<CommissionStatus, string> = {
  pending: "bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]",
  approved: "bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]",
  paid: "bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]",
  cancelled: "bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]",
};

const COMMISSION_FILTER_OPTIONS = [
  { value: "all", label: "كل العملاء" },
  { value: "has", label: "لهم عمولة" },
  { value: "none", label: "بدون عمولة" },
  { value: "pending", label: "العمولة: قيد الانتظار" },
  { value: "approved", label: "العمولة: معتمدة" },
  { value: "paid", label: "العمولة: مدفوعة" },
  { value: "cancelled", label: "العمولة: ملغاة" },
];

const REFERRAL_LABELS: Record<ReferralStatus, string> = {
  created: "جديد",
  contacted: "تم التواصل",
  redeemed: "قيد التنفيذ",
  expired: "منتهية",
  cancelled: "ملغي",
  completed: "مكتمل",
};

const REFERRAL_BADGE: Record<ReferralStatus, string> = {
  created: "bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE]",
  contacted: "bg-[#FAF5FF] text-[#7C3AED] border-[#DDD6FE]",
  redeemed: "bg-[#FFF7ED] text-[#EA580C] border-orange-500/20",
  expired: "bg-[#F7F7F5] text-[#62666D] border-[#E7E8EA]",
  cancelled: "bg-[#F1F2F3] text-[#62666D] border-[#E7E8EA]",
  completed: "bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]",
};

const SIZE_LABELS: Record<string, string> = {
  small: "صغيرة",
  medium: "متوسطة",
  large: "كبيرة",
};

function money(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(value || 0);
}

const EMPTY_STATS = {
  total: 0,
  pending: 0,
  approved: 0,
  paid: 0,
  cancelled: 0,
  pending_amount: 0,
  approved_amount: 0,
  paid_amount: 0,
};

export default function PartnerPortal({ businessName }: { businessName: string }) {
  const router = useRouter();
  const [commissions, setCommissions] = useState<CommissionWithDetails[]>([]);
  const [stats, setStats] = useState(EMPTY_STATS);
  const [commissionFilter, setCommissionFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [referrals, setReferrals] = useState<ReferralWithServices[]>([]);

  useEffect(() => { setPage(1); }, [commissionFilter, search]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const [commRes, refRes, s] = await Promise.all([
          getMyCommissions({}, { field: "created_at", direction: "desc" }, 1, 200),
          getMyReferrals({}, { field: "created_at", direction: "desc" }, 1, 200),
          getMyCommissionStats(),
        ]);
        if (cancelled) return;
        setCommissions(commRes.data || []);
        setReferrals(refRes.data || []);
        setStats(s);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  async function logout() {
    setLoggingOut(true);
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/dealer-login");
  }

  const commissionByReferral = useMemo(() => {
    const map = new Map<string, CommissionWithDetails>();
    for (const c of commissions) {
      if (c.referral_id && !map.has(c.referral_id)) map.set(c.referral_id, c);
    }
    return map;
  }, [commissions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return referrals.filter(r => {
      const c = commissionByReferral.get(r.id);
      if (commissionFilter === "has" && !c) return false;
      if (commissionFilter === "none" && c) return false;
      if (["pending", "approved", "paid", "cancelled"].includes(commissionFilter) && c?.status !== commissionFilter) return false;
      if (!q) return true;
      const hay = [r.referral_code, r.customer_name, r.customer_phone, r.vin, r.plate_number, r.car_make, r.car_model].filter(Boolean).join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [referrals, commissionByReferral, commissionFilter, search]);

  const perPage = 20;
  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  const summary = [
    {
      label: "إجمالي العمولات",
      value: money(stats.pending_amount + stats.approved_amount + stats.paid_amount),
      sub: `${stats.total} عملية`,
      icon: <FaMoneyBillWave />,
      iconWrap: "bg-[#FEF2F2] text-[#C4121A]",
      valueColor: "text-[#111214]",
    },
    {
      label: "قيد الانتظار",
      value: money(stats.pending_amount),
      sub: `${stats.pending} عملية`,
      icon: <FaClock />,
      iconWrap: "bg-[#FFFBEB] text-[#D97706]",
      valueColor: "text-[#B45309]",
    },
    {
      label: "معتمدة",
      value: money(stats.approved_amount),
      sub: `${stats.approved} عملية`,
      icon: <FaCheckCircle />,
      iconWrap: "bg-[#EFF6FF] text-[#2563EB]",
      valueColor: "text-[#1D4ED8]",
    },
    {
      label: "مدفوعة",
      value: money(stats.paid_amount),
      sub: `${stats.paid} عملية`,
      icon: <FaExchangeAlt />,
      iconWrap: "bg-[#ECFDF5] text-[#059669]",
      valueColor: "text-[#047857]",
    },
  ];

  return (
    <div className="min-h-screen bg-[#F6F6F4] text-[#111214] flex flex-col" dir="rtl">
      <header className="bg-white/95 backdrop-blur border-b border-[#E7E8EA] sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[72px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-white border border-[#E7E8EA] flex items-center justify-center shrink-0 overflow-hidden p-1">
              <Image src="/hima-logo.png" alt="الحماية" width={40} height={40} className="w-full h-full object-contain" priority />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-sm font-black text-[#111214]">الحماية</span>
                <span className="hidden sm:inline-flex text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#F7F7F5] border border-[#E7E8EA] text-[#62666D]">بوابة الشركاء</span>
              </div>
              <div className="text-[11px] text-[#9A9DA3] truncate mt-0.5">{businessName}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/partner/new-customer"
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl bg-[#C4121A] hover:bg-[#A90F16] text-white text-xs font-bold transition-colors shadow-sm"
            >
              <FaUserPlus className="text-[11px]" />
              <span className="hidden sm:inline">إضافة عميل جديد</span>
              <span className="sm:hidden">عميل جديد</span>
            </Link>
            <button
              onClick={logout}
              disabled={loggingOut}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-xl border border-[#E7E8EA] bg-white hover:bg-[#FAFAF9] hover:border-[#DCDDDF] text-xs font-bold text-[#62666D] transition-colors disabled:opacity-50"
            >
              <FaSignOutAlt className="text-[11px]" />
              <span className="hidden sm:inline">تسجيل الخروج</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-7 sm:py-8 space-y-6">
        <section className="relative overflow-hidden rounded-3xl bg-[#141518] text-white p-7 sm:p-9 shadow-sm">
          <div className="absolute inset-0 bg-gradient-to-l from-[#C4121A]/25 via-transparent to-transparent" />
          <div className="absolute -left-16 -top-24 w-72 h-72 rounded-full bg-[#C4121A]/15 blur-3xl" />
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
            <div>
              <span className="inline-flex items-center gap-2 text-[11px] font-bold text-[#FCA5A5] bg-[#C4121A]/15 border border-[#C4121A]/25 rounded-full px-3 py-1 mb-4">
                <FaHandshake className="text-[10px]" /> بوابة الشركاء
              </span>
              <h1 className="text-2xl sm:text-3xl font-black">لوحة إدارة الإحالات والعمولات</h1>
              <p className="text-sm text-[#A8ABB4] mt-2 leading-relaxed">متابعة حالة العملاء ومستحقاتك.</p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 lg:min-w-[420px]">
              <div className="bg-white/5 border border-white/10 rounded-2xl px-4 py-3 backdrop-blur-sm">
                <p className="text-[10px] font-bold text-[#A8ABB4] mb-1">الشريك</p>
                <p className="text-sm font-black text-white truncate" title={businessName}>{businessName}</p>
              </div>
              <div className="bg-white/5 border border-white/10 rounded-2xl px-4 py-3 backdrop-blur-sm">
                <p className="text-[10px] font-bold text-[#A8ABB4] mb-1">إجمالي العملاء</p>
                <p className="text-sm font-black text-white">{referrals.length}</p>
              </div>
              <div className="bg-white/5 border border-white/10 rounded-2xl px-4 py-3 backdrop-blur-sm col-span-2 sm:col-span-1">
                <p className="text-[10px] font-bold text-[#A8ABB4] mb-1">الحالة</p>
                <p className="text-sm font-black text-[#86EFAC] inline-flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-[#34D399]" />نشط</p>
              </div>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {summary.map((s) => (
            <div key={s.label} className="bg-white border border-[#E7E8EA] rounded-2xl p-5 shadow-sm hover:shadow-[0_8px_24px_rgba(17,18,20,0.04)] transition-shadow">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold text-[#7A7D82]">{s.label}</p>
                  <p className={`text-[28px] leading-none font-black mt-3 ${s.valueColor}`} dir="ltr">
                    {s.value} <span className="text-xs font-bold text-[#9A9DA3]">ر.س</span>
                  </p>
                </div>
                <span className={`w-10 h-10 rounded-xl flex items-center justify-center text-[15px] ${s.iconWrap}`}>{s.icon}</span>
              </div>
              <p className="text-[11px] text-[#9A9DA3] mt-4">{s.sub}</p>
            </div>
          ))}
        </section>

        <section className="bg-white border border-[#E7E8EA] rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 sm:px-6 py-5 border-b border-[#ECEDEC] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-[#111214]">سجل العملاء</h2>
              <p className="text-[12px] text-[#8A8D92] mt-1">عرض موحّد لحالة العميل وحالة العمولة وتواريخها.</p>
            </div>
            <div className="inline-flex items-center gap-2 text-[11px] font-bold text-[#62666D] bg-[#FAFAF9] border border-[#ECEDEC] rounded-lg px-3 py-2">
              <FaUsers className="text-[#9A9DA3] text-[10px]" />
              <span>{filtered.length} سجل</span>
            </div>
          </div>

          <div className="px-5 sm:px-6 py-4 border-b border-[#F0F0EE] bg-[#FCFCFB]">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-7">
                <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">بحث</label>
                <div className="relative">
                  <FaSearch className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A3A6AB] text-xs pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="ابحث باسم العميل، كود الإحالة، الجوال أو رقم اللوحة..."
                    className="w-full h-11 bg-white border border-[#E3E4E6] rounded-xl pr-9 pl-3 text-sm text-[#111214] placeholder-[#A3A6AB] focus:outline-none focus:border-[#C9CBCE] focus:ring-4 focus:ring-[#111214]/[0.03] transition-all"
                    autoComplete="off"
                  />
                </div>
              </div>
              <div className="md:col-span-3">
                <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">تصفية العمولة</label>
                <SelectList value={commissionFilter} onChange={v => setCommissionFilter(String(v || "all"))} options={COMMISSION_FILTER_OPTIONS} placeholder="كل العملاء" portal />
              </div>
              <div className="md:col-span-2 flex md:justify-end">
                {(search || commissionFilter !== "all") ? (
                  <button
                    onClick={() => { setSearch(""); setCommissionFilter("all"); setPage(1); }}
                    className="h-11 px-4 rounded-xl text-xs font-bold text-[#62666D] border border-transparent hover:border-[#E7E8EA] hover:bg-white transition-all"
                  >
                    مسح الفلاتر
                  </button>
                ) : <div className="h-11" />}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3">
              <FaSpinner className="animate-spin text-[#C4121A] text-xl" />
              <p className="text-xs font-bold text-[#9A9DA3]">جاري تحميل السجل...</p>
            </div>
          ) : pageRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-[#9A9DA3] px-6 text-center">
              <div className="w-14 h-14 rounded-2xl bg-[#F7F7F5] border border-[#ECEDEC] flex items-center justify-center mb-3">
                <FaBoxOpen className="text-xl text-[#B7B9BE]" />
              </div>
              <p className="text-sm font-bold text-[#4B4F55]">{search || commissionFilter !== "all" ? "لا توجد نتائج مطابقة" : "لم تتم إضافة عملاء بعد"}</p>
              <p className="text-[12px] text-[#9A9DA3] mt-1">{search || commissionFilter !== "all" ? "جرّب تعديل البحث أو الفلتر." : "ابدأ بإضافة أول عميل لتظهر بياناته هنا."}</p>
              {!search && commissionFilter === "all" && (
                <Link
                  href="/partner/new-customer"
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#C4121A] hover:bg-[#A90F16] text-white text-xs font-bold transition-colors"
                >
                  <FaUserPlus className="text-[11px]" /> إضافة عميل جديد
                </Link>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[980px]">
                <thead>
                  <tr className="bg-[#991B1B] border-b border-[#991B1B]">
                    <th className="text-right px-5 py-3.5 text-[11px] font-bold text-white">كود الإحالة</th>
                    <th className="text-right px-4 py-3.5 text-[11px] font-bold text-white">العميل</th>
                    <th className="text-right px-4 py-3.5 text-[11px] font-bold text-white">السيارة</th>
                    <th className="text-center px-4 py-3.5 text-[11px] font-bold text-white">اللوحة</th>
                    <th className="text-center px-4 py-3.5 text-[11px] font-bold text-white">حالة العميل</th>
                    <th className="text-center px-4 py-3.5 text-[11px] font-bold text-white">قيمة العمولة</th>
                    <th className="text-center px-4 py-3.5 text-[11px] font-bold text-white">حالة العمولة</th>
                    <th className="text-center px-4 py-3.5 text-[11px] font-bold text-white">تاريخ الاستحقاق</th>
                    <th className="text-center px-5 py-3.5 text-[11px] font-bold text-white">تاريخ إضافة العميل</th>
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((r) => {
                    const c = commissionByReferral.get(r.id);
                    const car = [r.car_make, r.car_model, r.car_year, r.car_color].filter(Boolean).join(" ");
                    return (
                      <tr key={r.id} className="border-b border-[#F0F0EE] last:border-0 hover:bg-[#FCFCFB] transition-colors">
                        <td className="px-5 py-4 text-right whitespace-nowrap">
                          <span className="inline-flex items-center font-bold text-[#111214] bg-[#F7F7F5] border border-[#ECEDEC] rounded-lg px-2.5 py-1 text-[12px]" dir="ltr">{r.referral_code}</span>
                        </td>
                        <td className="px-4 py-4 text-right">
                          <div className="font-bold text-[#111214]">{r.customer_name}</div>
                          <div className="text-[11px] text-[#8A8D92] inline-flex items-center gap-1.5 mt-1" dir="ltr"><FaPhone className="text-[9px]" />{r.customer_phone}</div>
                        </td>
                        <td className="px-4 py-4 text-right text-xs text-[#62666D]">
                          {car ? (
                            <div className="inline-flex flex-col items-start gap-0.5">
                              <span className="inline-flex items-center gap-1.5 text-[#3F4247]"><FaCar className="text-[10px] text-[#A3A6AB] shrink-0" /><span className="font-medium">{car}</span></span>
                              {r.size && <span className="text-[10px] text-[#9A9DA3] pr-4">{SIZE_LABELS[r.size] || r.size}</span>}
                            </div>
                          ) : (
                            <span className="text-xs text-[#9A9DA3]">غير محددة</span>
                          )}
                        </td>
                        <td className="px-4 py-4 text-center">
                          {r.plate_number ? (
                            <div className="w-[132px] mx-auto">
                              <SaudiPlate plate={r.plate_number} />
                            </div>
                          ) : (
                            <span className="text-xs text-[#9A9DA3]">غير مسجلة</span>
                          )}
                        </td>
                        <td className="px-4 py-4 text-center">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold border ${REFERRAL_BADGE[r.status] || "bg-[#F7F7F5] text-[#62666D] border-[#E7E8EA]"}`}>
                            {REFERRAL_LABELS[r.status] || r.status}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-center font-black text-[#111214] whitespace-nowrap" dir="ltr">
                          {c ? <>{money(c.calculated_amount)} <span className="text-[10px] font-bold text-[#9A9DA3]">ر.س</span></> : <span className="text-xs font-bold text-[#9A9DA3]">لم تُستحق بعد</span>}
                        </td>
                        <td className="px-4 py-4 text-center">
                          {c ? (
                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold border ${STATUS_BADGE[c.status] || "bg-[#F7F7F5] text-[#62666D] border-[#E7E8EA]"}`}>
                              {STATUS_LABELS[c.status] || c.status}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold border bg-[#FAFAF9] text-[#9A9DA3] border-[#E7E8EA]">لم تُستحق بعد</span>
                          )}
                        </td>
                        <td className="px-4 py-4 text-center text-xs text-[#62666D] whitespace-nowrap">
                          {(r.completed_at || c?.approved_at || c?.created_at) ? (
                            <span className="inline-flex items-center justify-center gap-1.5"><FaCalendarAlt className="text-[10px] text-[#A3A6AB]" />{new Date((r.completed_at || c?.approved_at || c?.created_at) as string).toLocaleDateString("en-GB")}</span>
                          ) : (
                            <span className="text-xs text-[#9A9DA3]">لم تُستحق بعد</span>
                          )}
                        </td>
                        <td className="px-5 py-4 text-center text-xs text-[#62666D] whitespace-nowrap">
                          <span className="inline-flex items-center justify-center gap-1.5"><FaCalendarAlt className="text-[10px] text-[#A3A6AB]" />{new Date(r.created_at).toLocaleDateString("en-GB")}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-[#ECEDEC] bg-[#FCFCFB] text-xs text-[#62666D]">
              <span>عرض <span className="font-bold text-[#111214]">{pageRows.length}</span> من <span className="font-bold text-[#111214]">{filtered.length}</span> سجل</span>
              <div className="flex items-center gap-2">
                <button disabled={safePage <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} className="h-9 px-3 rounded-lg border border-[#E3E4E6] bg-white disabled:opacity-40 hover:bg-[#F7F7F5] font-bold transition-colors">السابق</button>
                <span className="min-w-[72px] text-center font-bold text-[#111214]">صفحة {safePage} / {totalPages}</span>
                <button disabled={safePage >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))} className="h-9 px-3 rounded-lg border border-[#E3E4E6] bg-white disabled:opacity-40 hover:bg-[#F7F7F5] font-bold transition-colors">التالي</button>
              </div>
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-[#E7E8EA] bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-white border border-[#E7E8EA] flex items-center justify-center shrink-0 overflow-hidden p-1">
                <Image src="/hima-logo.png" alt="الحماية" width={36} height={36} className="w-full h-full object-contain" />
              </div>
              <div>
                <p className="text-sm font-black text-[#111214]">الحماية</p>
                <p className="text-[11px] text-[#9A9DA3] mt-0.5">بوابة الشركاء لإدارة العملاء والعمولات</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FAFAF9] border border-[#ECEDEC] text-[11px] font-bold text-[#62666D]">
                <FaUsers className="text-[10px] text-[#A3A6AB]" />
                {filtered.length} عميل
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FAFAF9] border border-[#ECEDEC] text-[11px] font-bold text-[#62666D]">
                <FaCalendarAlt className="text-[10px] text-[#A3A6AB]" />
                {new Date().getFullYear()}
              </span>
            </div>
          </div>

          <div className="mt-4 pt-4 border-t border-[#F0F0EE] flex flex-col md:flex-row md:items-center md:justify-between gap-2">
            <p className="text-[11px] text-[#8A8D92] leading-relaxed">تظهر حالة العميل والعمولة بعد اكتمال الإحالة واعتمادها حسب سياسة النظام.</p>
            <p className="text-[11px] text-[#A3A6AB]">© {new Date().getFullYear()} الحماية. جميع الحقوق محفوظة.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
