"use client";

import { useState, useEffect } from "react";
import {
  FaSpinner,
  FaMoneyBillWave,
  FaClock,
  FaCheckCircle,
  FaBoxOpen,
  FaExchangeAlt,
} from "react-icons/fa";
import SelectList from "@/components/ui/SelectList";
import { getMyCommissions, getMyCommissionStats } from "@/app/actions/commission";
import type { CommissionStatus, CommissionWithDetails } from "@/lib/types";
import DateDisplay from '@/components/ui/DateDisplay'

const STATUS_LABELS: Record<CommissionStatus, string> = {
  pending: "قيد الانتظار",
  approved: "معتمدة",
  paid: "مدفوعة",
  cancelled: "ملغاة",
};

const STATUS_BADGE: Record<CommissionStatus, string> = {
  pending: "bg-[#FFFBEB] text-[#D97706] border-[#FDE68A]",
  approved: "bg-[#EFF6FF] text-[#2563EB] border-[#BFDBFE]",
  paid: "bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]",
  cancelled: "bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]",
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

export default function DealerCommissionsPage() {
  const [rows, setRows] = useState<CommissionWithDetails[]>([]);
  const [stats, setStats] = useState(EMPTY_STATS);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => { setPage(1); }, [statusFilter]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const [result, s] = await Promise.all([
          getMyCommissions(
            statusFilter === "all" ? {} : { status: statusFilter as CommissionStatus },
            { field: "created_at", direction: "desc" },
            page,
            20,
          ),
          getMyCommissionStats(),
        ]);
        if (cancelled) return;
        setRows(result.data || []);
        setTotal(result.total || 0);
        setTotalPages(result.total_pages || 1);
        setStats(s);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [statusFilter, page]);

  const summary = [
    { label: "إجمالي العمولات", value: money(stats.pending_amount + stats.approved_amount + stats.paid_amount), sub: `${stats.total} عمولة`, icon: <FaMoneyBillWave />, color: "text-[#111214]", bg: "bg-[#DC2626]/10 text-[#DC2626]" },
    { label: "قيد الانتظار", value: money(stats.pending_amount), sub: `${stats.pending} عمولة`, icon: <FaClock />, color: "text-[#D97706]", bg: "bg-[#FFFBEB] text-[#D97706]" },
    { label: "معتمدة", value: money(stats.approved_amount), sub: `${stats.approved} عمولة`, icon: <FaCheckCircle />, color: "text-[#2563EB]", bg: "bg-[#EFF6FF] text-[#2563EB]" },
    { label: "مدفوعة", value: money(stats.paid_amount), sub: `${stats.paid} عمولة`, icon: <FaExchangeAlt />, color: "text-[#059669]", bg: "bg-[#ECFDF5] text-[#059669]" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#111214] flex items-center gap-2">
          <FaMoneyBillWave className="text-[#C4121A]" /> عمولاتي
        </h1>
        <p className="text-[#62666D] mt-1">متابعة عمولاتك وحالة اعتمادها وصرفها</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {summary.map(s => (
          <div key={s.label} className="card-light rounded-2xl border border-[#E7E8EA] p-5">
            <div className="flex items-center justify-between gap-3">
              <span className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg ${s.bg}`}>{s.icon}</span>
              <span className="text-xs font-medium text-[#9A9DA3]">{s.sub}</span>
            </div>
            <p className="text-xs font-bold text-[#62666D] mt-4">{s.label}</p>
            <p className={`text-2xl font-black mt-1 ${s.color}`} dir="ltr">{s.value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white border border-[#E7E8EA] rounded-2xl p-4">
        <div className="w-full sm:w-56">
          <label className="text-[11px] font-bold text-[#62666D] mb-1.5 block">الحالة</label>
          <SelectList
            value={statusFilter}
            onChange={v => setStatusFilter(String(v || "all"))}
            options={[
              { value: "all", label: "كل الحالات" },
              { value: "pending", label: "قيد الانتظار" },
              { value: "approved", label: "معتمدة" },
              { value: "paid", label: "مدفوعة" },
              { value: "cancelled", label: "ملغاة" },
            ]}
            placeholder="كل الحالات"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <FaSpinner className="animate-spin text-[#C4121A] text-2xl" />
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-[#9A9DA3] bg-white border border-[#E7E8EA] rounded-2xl">
          <FaBoxOpen className="text-4xl mb-3" />
          <p className="text-sm font-medium">لا توجد عمولات</p>
        </div>
      ) : (
        <div className="bg-white border border-[#E7E8EA] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E7E8EA] bg-[#F7F7F5]">
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">الإحالة</th>
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">العميل</th>
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">الخدمة</th>
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">المبلغ</th>
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">الحالة</th>
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">تاريخ الإنشاء</th>
                  <th className="text-right px-4 py-3 text-xs font-bold text-[#62666D]">تاريخ الصرف</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(c => (
                  <tr key={c.id} className="border-b border-[#E7E8EA] hover:bg-[#F7F7F5]/50">
                    <td className="px-4 py-3 font-bold text-[#111214] whitespace-nowrap" dir="ltr">{c.referral?.referral_code || "—"}</td>
                    <td className="px-4 py-3 text-[#62666D]">{c.referral?.customer_name || "—"}</td>
                    <td className="px-4 py-3 text-[#62666D]">{c.service?.name || "—"}</td>
                    <td className="px-4 py-3 font-black text-[#111214] whitespace-nowrap" dir="ltr">{money(c.calculated_amount)}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-bold border ${STATUS_BADGE[c.status] || "bg-[#F7F7F5] text-[#62666D] border-[#E7E8EA]"}`}>
                        {STATUS_LABELS[c.status] || c.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[#62666D] text-xs whitespace-nowrap"><DateDisplay date={c.created_at} /></td>
                    <td className="px-4 py-3 text-[#62666D] text-xs whitespace-nowrap">{c.paid_at ? <DateDisplay date={c.paid_at} /> : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-[#E7E8EA] text-xs text-[#62666D]">
            <span>إجمالي: <span className="font-bold text-[#111214]">{total}</span>{stats.cancelled > 0 && ` (ملغاة: ${stats.cancelled})`}</span>
            <div className="flex items-center gap-2">
              <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-3 py-1.5 rounded-lg border border-[#E7E8EA] disabled:opacity-40 hover:bg-[#F7F7F5] font-bold">السابق</button>
              <span className="font-bold">{page} / {totalPages}</span>
              <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)} className="px-3 py-1.5 rounded-lg border border-[#E7E8EA] disabled:opacity-40 hover:bg-[#F7F7F5] font-bold">التالي</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
