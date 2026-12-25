"use client";

import { useState } from "react";
import Link from "next/link";
import {
  FaSpinner,
  FaCheckCircle,
  FaExclamationTriangle,
  FaArrowRight,
} from "react-icons/fa";
import { createReferral, type VehicleSize } from "@/app/actions/referral";
import { isArabicTextOrNull, ARABIC_ONLY_ERROR } from "@/lib/arabic-text";
import SelectList from "@/components/ui/SelectList";

export default function NewReferralPage() {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [code, setCode] = useState("");
  const [form, setForm] = useState({
    customer_name: "",
    customer_phone: "",
    car_make: "",
    car_model: "",
    car_year: "",
    car_color: "",
    vin: "",
    plate_number: "",
    size: "",
    notes: "",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (
      !isArabicTextOrNull(form.car_make) ||
      !isArabicTextOrNull(form.car_model) ||
      !isArabicTextOrNull(form.car_color)
    ) {
      setError(ARABIC_ONLY_ERROR);
      return;
    }
    if (!form.vin.trim()) {
      setError("الرقم التسلسلي مطلوب");
      return;
    }
    if (!form.plate_number.trim()) {
      setError("رقم اللوحة مطلوب");
      return;
    }

    setSubmitting(true);
    setError("");

    const result = await createReferral({
      customer_name: form.customer_name,
      customer_phone: form.customer_phone,
      car_make: form.car_make || undefined,
      car_model: form.car_model || undefined,
      car_year: form.car_year ? Number(form.car_year) : undefined,
      car_color: form.car_color || undefined,
      vin: form.vin.trim(),
      plate_number: form.plate_number.trim(),
      size: (form.size || undefined) as VehicleSize | undefined,
      notes: form.notes || undefined,
    });

    setSubmitting(false);

    if (result.success && result.referral_code) {
      setCode(result.referral_code);
      setSuccess(true);
    } else {
      setError(result.error || "حدث خطأ غير متوقع");
    }
  };

  if (success) {
    return (
      <div className="max-w-lg mx-auto">
        <div className="card-light rounded-2xl border border-[#E7E8EA] p-8 text-center">
          <div className="w-16 h-16 bg-green-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <FaCheckCircle className="text-green-500 text-3xl" />
          </div>
          <h2 className="text-xl font-bold text-[#111214] mb-2">تم إنشاء الإحالة بنجاح</h2>
          <p className="text-[#62666D] mb-6">رقم الإحالة</p>
          <div className="bg-[#F1F2F3] rounded-xl px-6 py-4 mb-6">
            <span className="text-2xl font-mono font-bold text-[#C4121A]">{code}</span>
          </div>
          <p className="text-[#62666D] text-sm mb-6">
            شارك هذا الرقم مع العميل. يمكن استخدامه عند الحجز.
          </p>
          <div className="flex gap-3">
            <Link
              href="/dealer/referrals"
              className="flex-1 flex items-center justify-center gap-2 bg-[#C4121A] hover:bg-[#A00F16] text-white py-3 rounded-xl font-medium transition-colors"
            >
              العودة للإحالات
            </Link>
            <button
              onClick={() => {
                setSuccess(false);
                setCode("");
                setForm({
                  customer_name: "",
                  customer_phone: "",
                  car_make: "",
                  car_model: "",
                  car_year: "",
                  car_color: "",
                  vin: "",
                  plate_number: "",
                  size: "",
                  notes: "",
                });
              }}
              className="px-6 py-3 bg-[#F1F2F3] hover:bg-[#E7E8EA] text-[#111214] rounded-xl transition-colors"
            >
              إحالة جديدة
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto">
      <div className="mb-6">
        <Link
          href="/dealer/referrals"
          className="inline-flex items-center gap-2 text-[#62666D] hover:text-[#111214] transition-colors"
        >
          <FaArrowRight /> العودة للإحالات
        </Link>
      </div>

      <div className="card-light rounded-2xl border border-[#E7E8EA]">
        <div className="px-6 py-4 border-b border-[#E7E8EA]">
          <h2 className="text-lg font-bold text-[#111214]">إحالة عميل جديد</h2>
          <p className="text-[#62666D] text-sm mt-1">أدخل بيانات العميل المراد إحالته</p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4" autoComplete="off">
          {error && (
            <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl p-3 text-red-600">
              <FaExclamationTriangle /> {error}
            </div>
          )}

          <div>
            <label className="label-light block text-sm mb-1">اسم العميل *</label>
            <input
              type="text"
              required
              value={form.customer_name}
              onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
              className="input-light w-full rounded-xl px-4 py-2.5"
              placeholder="الاسم الكامل"
             autoComplete="off"/>
          </div>

          <div>
            <label className="label-light block text-sm mb-1">رقم الهاتف *</label>
            <input
              type="tel"
              required
              dir="ltr"
              inputMode="numeric"
              maxLength={10}
              value={form.customer_phone}
              onChange={(e) => setForm({ ...form, customer_phone: e.target.value.replace(/[^0-9]/g, '').slice(0, 10) })}
              className="input-light w-full rounded-xl px-4 py-2.5 text-left"
              placeholder="05XXXXXXXX"
             autoComplete="off"/>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label-light block text-sm mb-1">ماركة السيارة</label>
              <input
                type="text"
                value={form.car_make}
                onChange={(e) => setForm({ ...form, car_make: e.target.value })}
                className="input-light w-full rounded-xl px-4 py-2.5"
                placeholder="مثال: تويوتا"
               autoComplete="off"/>
            </div>
            <div>
              <label className="label-light block text-sm mb-1">الموديل</label>
              <input
                type="text"
                value={form.car_model}
                onChange={(e) => setForm({ ...form, car_model: e.target.value })}
                className="input-light w-full rounded-xl px-4 py-2.5"
                placeholder="مثال: كامري"
               autoComplete="off"/>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label-light block text-sm mb-1">سنة الصنع</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                value={form.car_year}
                onChange={(e) => setForm({ ...form, car_year: e.target.value.replace(/[^0-9]/g, '') })}
                className="input-light w-full rounded-xl px-4 py-2.5"
                placeholder="2024"
               autoComplete="off"/>
            </div>
            <div>
              <label className="label-light block text-sm mb-1">اللون</label>
              <input
                type="text"
                value={form.car_color}
                onChange={(e) => setForm({ ...form, car_color: e.target.value })}
                className="input-light w-full rounded-xl px-4 py-2.5"
                placeholder="أبيض"
               autoComplete="off"/>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label-light block text-sm mb-1">الرقم التسلسلي *</label>
              <input
                type="text"
                dir="ltr"
                inputMode="numeric"
                maxLength={32}
                required
                value={form.vin}
                onChange={(e) => setForm({ ...form, vin: e.target.value.replace(/[^0-9]/g, "") })}
                className="input-light w-full rounded-xl px-4 py-2.5 text-left"
                placeholder="أرقام فقط"
                autoComplete="off"/>
            </div>
            <div>
              <label className="label-light block text-sm mb-1">حجم السيارة</label>
              <SelectList
                value={form.size}
                onChange={(v) => setForm({ ...form, size: String(v || "") })}
                options={[
                  { value: "", label: "بدون تحديد" },
                  { value: "small", label: "صغيرة" },
                  { value: "medium", label: "متوسطة" },
                  { value: "large", label: "كبيرة" },
                ]}
                placeholder="بدون تحديد"
                ariaLabel="حجم السيارة"
                portal
              />
            </div>
          </div>

          <div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label-light block text-sm mb-1">حروف اللوحة *</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={form.plate_number.split(' ')[0] || ''}
                  onChange={(e) => {
                    const map: Record<string,string> = {A:'ا',B:'ب',J:'ح',D:'د',R:'ر',S:'س',X:'ص',T:'ط',E:'ع',G:'ق',K:'ك',L:'ل',M:'م',N:'ن',H:'هـ',U:'و',V:'ى'};
                    const letters = Array.from(e.target.value.replace(/[ً-ٰٟ]/g,'')).map(ch => {
                      if (/[A-Za-z]/.test(ch)) return map[ch.toUpperCase()] || '';
                      if (/[ء-ي]/.test(ch)) return ch;
                      return '';
                    }).filter(Boolean).slice(0,3).join('');
                    const digits = (form.plate_number.split(' ')[1] || '').replace(/[^0-9]/g, '').slice(0,4);
                    setForm({ ...form, plate_number: (letters + ' ' + digits).trim() });
                  }}
                  className="input-light w-full rounded-xl px-4 py-2.5"
                  placeholder="ادخل حروف اللوحة"
                  autoComplete="off"
                />
              </div>
              <div>
                <label className="label-light block text-sm mb-1">رقم اللوحة *</label>
                <input
                  type="text"
                  dir="ltr"
                  inputMode="numeric"
                  required
                  maxLength={4}
                  value={(form.plate_number.split(' ')[1] || '').replace(/[^0-9]/g, '').slice(0,4)}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^0-9]/g, '').slice(0,4);
                    const letters = (form.plate_number.split(' ')[0] || '');
                    setForm({ ...form, plate_number: (letters + ' ' + digits).trim() });
                  }}
                  className="input-light w-full rounded-xl px-4 py-2.5 text-left"
                  placeholder="ادخل رقم اللوحة"
                  autoComplete="off"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="label-light block text-sm mb-1">ملاحظات</label>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="textarea-light w-full rounded-xl px-4 py-2.5 resize-none"
              placeholder="ملاحظات إضافية..."
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !form.customer_name || !form.customer_phone || !form.vin}
            className="w-full bg-[#C4121A] hover:bg-[#A00F16] text-white py-3 rounded-xl font-medium disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
          >
            {submitting ? (
              <FaSpinner className="animate-spin" />
            ) : (
              <FaCheckCircle />
            )}
            {submitting ? "جاري الإنشاء..." : "إنشاء الإحالة"}
          </button>
        </form>
      </div>
    </div>
  );
}
