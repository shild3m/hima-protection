'use client'

import { useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createBooking } from "@/app/actions/booking";
import { formatPrice, formatDuration } from "@/lib/service-utils";
import type { Service } from "@/lib/service-utils";
import {
  FaUser,
  FaPhone,
  FaClock,
  FaCheckCircle,
  FaExclamationTriangle,
  FaSpinner,
  FaPaintBrush,
  FaTimes,
  FaEdit,
} from "react-icons/fa";
import { getServiceIcon } from "@/lib/service-icons";


export default function BookingForm({ services }: { services: Service[] }) {
  return (
    <Suspense fallback={null}>
      <BookingFormContent services={services} />
    </Suspense>
  );
}

function BookingFormContent({ services }: { services: Service[] }) {
  const searchParams = useSearchParams();
  const preselectedServiceId = searchParams.get("service");
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(
    preselectedServiceId && services.some((s) => s.id === preselectedServiceId)
      ? [preselectedServiceId]
      : []
  );
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [bookingRef, setBookingRef] = useState("");
  const [showConfirm, setShowConfirm] = useState(false);

  const [formData, setFormData] = useState({
    customerName: "",
    customerPhone: "",
  });

  const [errors, setErrors] = useState<Record<string, string>>({});

  const selectedServices = services.filter((s) => selectedServiceIds.includes(s.id));

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    const nextValue =
      name === "customerPhone" ? value.replace(/[^0-9]/g, "").slice(0, 10) : value;
    setFormData((prev) => ({ ...prev, [name]: nextValue }));
    if (errors[name]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        return next;
      });
    }
  };

  const toggleService = (id: string) => {
    setSelectedServiceIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
    if (errors.service) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.service;
        return next;
      });
    }
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};
    const name = formData.customerName.trim();

    if (name.length < 2) {
      newErrors.customerName = "الاسم مطلوب (حرفين على الأقل)";
    } else if (name.length > 60) {
      newErrors.customerName = "الاسم طويل جدًا (الحد 60 حرف)";
    } else if (!/^[\p{Script=Arabic}\s]+$/u.test(name)) {
      newErrors.customerName = "الاسم يجب أن يكون بحروف عربية فقط (بدون أرقام أو رموز)";
    }

    const phone = formData.customerPhone.trim();
    if (!/^05\d{8}$/.test(phone)) {
      newErrors.customerPhone = "رقم الجوال يجب أن يكون 10 أرقام ويبدأ بـ 05 (مثال: 05XXXXXXXX)";
    }

    if (selectedServiceIds.length === 0) {
      newErrors.service = "يرجى اختيار خدمة واحدة على الأقل";
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!validate()) return;
    setShowConfirm(true);
  };

  const confirmAndSubmit = async () => {
    if (selectedServiceIds.length === 0) return;
    setSubmitting(true);
    setError("");

    try {
      const idempotencyKey = crypto.randomUUID();

      const result = await createBooking({
        customerName: formData.customerName.trim(),
        customerPhone: formData.customerPhone.trim(),
        serviceIds: selectedServiceIds,
        idempotencyKey,
      });

      if (result.success) {
        setBookingRef(result.bookingId?.slice(0, 8) || "");
        setShowConfirm(false);
        setSubmitted(true);
      } else {
        setShowConfirm(false);
        setError(result.error || "حدث خطأ أثناء إنشاء الحجز");
      }
    } catch {
      setShowConfirm(false);
      setError("حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="min-h-screen bg-[#0A0A0B] text-white">
        <main className="pt-24 pb-16 flex items-center justify-center">
          <div className="max-w-md mx-auto px-4 text-center">
            <div className="card p-10">
              <div className="w-20 h-20 bg-[#10B981]/10 rounded-full flex items-center justify-center mx-auto mb-6">
                <FaCheckCircle className="text-[#10B981] text-4xl" />
              </div>
              <h1 className="text-3xl font-black mb-4">تم استلام طلب الحجز بنجاح</h1>
              <p className="text-[#A0A0B8] mb-2">شكرًا لك {formData.customerName}</p>
              <p className="text-[#A0A0B8] mb-8">سيتواصل معك فريقنا قريبًا لتأكيد الموعد.</p>
              <div className="bg-[#1A1B1E] rounded-xl p-4 mb-6 text-right">
                <p className="text-sm text-[#6B6B80] mb-1">الخدمات المختارة</p>
                <p className="font-bold">
                  {selectedServices.length > 0
                    ? selectedServices.map((s) => s.name).join(' + ')
                    : '—'}
                </p>
                {bookingRef && (
                  <>
                    <p className="text-sm text-[#6B6B80] mt-3 mb-1">رقم الطلب</p>
                    <p className="font-bold text-[#C4121A]">#{bookingRef}</p>
                  </>
                )}
              </div>
              <Link href="/services" className="btn-primary btn-md inline-block">
                العودة للخدمات
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0A0B] text-white">
      <main className="pt-24 pb-16">
        {/* Hero */}
        <section className="section-sm">
          <div className="container">
            <div className="section-header">
              <p className="section-label">حجز موعد</p>
              <h1 className="section-title">احجز موعد <span className="text-[#C4121A]">الآن</span></h1>
              <p className="section-desc">اختر الخدمة المناسبة وأكمل نموذج الحجز وسنتواصل معك لتأكيد الموعد</p>
            </div>
          </div>
        </section>

        {/* Service Selection */}
        <section className="section-sm">
          <div className="container">
            <div className="flex items-center justify-between gap-3 mb-6">
              <h2 className="text-2xl font-black">اختر الخدمة</h2>
              {selectedServiceIds.length > 0 && (
                <span className="text-sm text-[#A0A0B8]">
                  تم اختيار <span className="text-white font-bold">{selectedServiceIds.length}</span> {selectedServiceIds.length === 1 ? 'خدمة' : 'خدمات'}
                </span>
              )}
            </div>

            {services.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">
                  <FaPaintBrush className="text-2xl" />
                </div>
                <h3 className="empty-state-title">لا توجد خدمات متاحة حالياً</h3>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {services.map((service) => {
                  const Icon = getServiceIcon(service.icon_key);
                  const isSelected = selectedServiceIds.includes(service.id);
                  const price = formatPrice(service.base_price);
                  const duration = formatDuration(service.duration_minutes);

                  return (
                    <button
                      key={service.id}
                      type="button"
                      onClick={() => toggleService(service.id)}
                      className={`text-right border rounded-xl p-5 transition-all ${
                        isSelected
                          ? "bg-[#111214] border-[#C4121A] shadow-[0_0_20px_rgba(196,18,26,0.15)]"
                          : "bg-[#111214] border-white/[0.06] hover:border-white/[0.12]"
                      }`}
                    >
                      <div className="flex items-center gap-3 mb-3">
                        <div
                          className={`w-10 h-10 rounded-lg flex items-center justify-center ${
                            isSelected ? "bg-[#C4121A]/20" : "bg-white/[0.04]"
                          }`}
                        >
                          <Icon
                            className={isSelected ? "text-[#C4121A]" : "text-[#6B6B80]"}
                          />
                        </div>
                        <span className="font-bold flex-1">{service.name}</span>
                        {isSelected && (
                          <span className="w-5 h-5 rounded-full bg-[#C4121A] flex items-center justify-center text-white text-[10px] font-bold">✓</span>
                        )}
                      </div>
                      <div className="flex items-center justify-between">
                        {price ? (
                          <span className="text-[#C4121A] font-bold">{price}</span>
                        ) : (
                          <span className="text-[#6B6B80] text-sm">حسب المقاس</span>
                        )}
                        {duration && (
                          <span className="text-[#6B6B80] text-xs flex items-center gap-1">
                            <FaClock className="text-[10px]" />
                            {duration}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {errors.service && (
              <p className="text-[#EF4444] text-sm mt-2 flex items-center gap-1">
                <FaExclamationTriangle className="text-xs" />
                {errors.service}
              </p>
            )}
          </div>
        </section>

        {/* Booking Form */}
        {selectedServiceIds.length > 0 && (
          <section className="section-sm">
            <div className="container max-w-3xl">
              <h2 className="text-2xl font-black mb-6">بيانات الحجز</h2>

              {error && (
                <div className="flex items-center gap-3 p-4 bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-xl mb-6">
                  <FaExclamationTriangle className="text-[#EF4444] shrink-0" />
                  <p className="text-[#F87171] text-sm">{error}</p>
                </div>
              )}

              <form onSubmit={handleSubmit} className="card p-8 space-y-5">
                <div className="border-b border-white/[0.06] pb-5 mb-5">
                  <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
                    <span className="text-[#C4121A]">01</span> معلومات التواصل
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="label">
                        <FaUser className="inline ml-1 text-xs" />
                        الاسم الكامل *
                      </label>
                      <input
                        type="text"
                        name="customerName"
                        value={formData.customerName}
                        onChange={handleChange}
                        className={`input ${errors.customerName ? '!border-[#EF4444]/50' : ''}`}
                        placeholder="الاسم الكامل"
                        maxLength={60}
                        autoComplete="name"
                      />
                      {errors.customerName && (
                        <p className="error-text">{errors.customerName}</p>
                      )}
                    </div>
                    <div>
                      <label className="label">
                        <FaPhone className="inline ml-1 text-xs" />
                        رقم الجوال *
                      </label>
                      <input
                        type="tel"
                        name="customerPhone"
                        value={formData.customerPhone}
                        onChange={handleChange}
                        className={`input ${errors.customerPhone ? '!border-[#EF4444]/50' : ''}`}
                        placeholder="05XXXXXXXX"
                        inputMode="numeric"
                        maxLength={10}
                        autoComplete="tel"
                        dir="ltr"
                      />
                      {errors.customerPhone && (
                        <p className="error-text">{errors.customerPhone}</p>
                      )}
                    </div>
                  </div>
                  <p className="text-[#6B6B80] text-xs mt-4">
                    * سيتم إكمال تفاصيل السيارة والموعد من قبل الفريق عند التواصل معك.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="btn-primary btn-lg w-full flex items-center justify-center gap-2"
                >
                  {submitting ? (
                    <>
                      <FaSpinner className="animate-spin" />
                      جاري الإرسال...
                    </>
                  ) : (
                    "تأكيد الحجز"
                  )}
                </button>
              </form>
            </div>
          </section>
        )}
      </main>

      {/* Confirmation modal */}
      {showConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => { if (!submitting) setShowConfirm(false); }}
        >
          <div
            className="bg-[#111214] border border-white/[0.08] rounded-2xl w-full max-w-md p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-black text-white">تأكيد البيانات</h3>
              <button
                type="button"
                onClick={() => { if (!submitting) setShowConfirm(false); }}
                className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] flex items-center justify-center text-[#A0A0B8]"
                aria-label="إغلاق"
              >
                <FaTimes className="text-sm" />
              </button>
            </div>

            <p className="text-[#A0A0B8] text-sm mb-5">
              هل أنت متأكد من صحة بياناتك؟ يرجى مراجعتها قبل التأكيد.
            </p>

            <div className="bg-[#1A1B1E] rounded-xl p-4 space-y-3 mb-6 text-sm">
              <div className="flex items-start justify-between gap-4">
                <span className="text-[#6B6B80] shrink-0">الاسم</span>
                <span className="font-bold text-white text-left">{formData.customerName.trim()}</span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="text-[#6B6B80] shrink-0">رقم الجوال</span>
                <span className="font-bold text-white" dir="ltr">{formData.customerPhone.trim()}</span>
              </div>
              <div className="flex items-start justify-between gap-4">
                <span className="text-[#6B6B80] shrink-0">الخدمات</span>
                <span className="font-bold text-white text-left">
                  {selectedServices.map((s) => s.name).join(' + ')}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={confirmAndSubmit}
                disabled={submitting}
                className="btn-primary btn-md flex-1 flex items-center justify-center gap-2"
              >
                {submitting ? (
                  <>
                    <FaSpinner className="animate-spin" />
                    جاري الإرسال...
                  </>
                ) : (
                  <>
                    <FaCheckCircle />
                    تأكيد
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => { if (!submitting) setShowConfirm(false); }}
                disabled={submitting}
                className="px-4 py-2.5 rounded-xl border border-white/[0.1] text-[#A0A0B8] hover:text-white hover:bg-white/[0.04] text-sm font-bold flex items-center gap-2"
              >
                <FaEdit className="text-xs" />
                تعديل
              </button>
              <button
                type="button"
                onClick={() => { if (!submitting) { setShowConfirm(false); setError(''); } }}
                disabled={submitting}
                className="px-4 py-2.5 rounded-xl text-[#6B6B80] hover:text-white text-sm font-bold"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
