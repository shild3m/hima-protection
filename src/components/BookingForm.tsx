'use client'

import { useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createBooking } from "@/app/actions/booking";
import { useSiteInfo } from "@/components/SiteInfoProvider";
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
  FaMapMarkerAlt,
} from "react-icons/fa";
import { getServiceIcon } from "@/lib/service-icons";

type BookingStage = "services" | "branch" | "details";

export default function BookingForm({ services }: { services: Service[] }) {
  return (
    <Suspense fallback={null}>
      <BookingFormContent services={services} />
    </Suspense>
  );
}

function BookingFormContent({ services }: { services: Service[] }) {
  const searchParams = useSearchParams();
  const siteInfo = useSiteInfo();
  const preselectedServiceId = searchParams.get("service");
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(
    preselectedServiceId && services.some((s) => s.id === preselectedServiceId)
      ? [preselectedServiceId]
      : []
  );
  const [stage, setStage] = useState<BookingStage>("services");
  const [selectedBranch, setSelectedBranch] = useState("");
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

  const validateServices = (): boolean => {
    if (selectedServiceIds.length === 0) {
      setErrors((prev) => ({
        ...prev,
        service: "يرجى اختيار خدمة واحدة على الأقل",
      }));
      return false;
    }
    setErrors((prev) => {
      const next = { ...prev };
      delete next.service;
      return next;
    });
    return true;
  };

  const handleContinue = () => {
    setError("");
    if (!validateServices()) return;
    setStage("branch");
  };

  const chooseBranch = (name: string) => {
    setSelectedBranch(name);
    setError("");
    setStage("details");
  };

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
    if (selectedServiceIds.length === 0 || !selectedBranch) return;
    setSubmitting(true);
    setError("");

    try {
      const idempotencyKey = crypto.randomUUID();

      const result = await createBooking({
        customerName: formData.customerName.trim(),
        customerPhone: formData.customerPhone.trim(),
        serviceIds: selectedServiceIds,
        branchName: selectedBranch || undefined,
        notes: selectedBranch ? `الفرع: ${selectedBranch}` : undefined,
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
                {selectedBranch && (
                  <>
                    <p className="text-sm text-[#6B6B80] mt-3 mb-1">الفرع</p>
                    <p className="font-bold">{selectedBranch}</p>
                  </>
                )}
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
        <section className="section-sm relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[720px] h-[320px] rounded-full bg-[#C4121A]/12 blur-[110px]" />
            <div className="absolute top-10 right-[10%] w-[220px] h-[220px] rounded-full bg-[#C4121A]/10 blur-[80px]" />
            <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#C4121A]/40 to-transparent" />
          </div>
          <div className="container relative">
            <div className="section-header">
              <p className="section-label">حجز موعد</p>
              <h1 className="section-title">
                احجز موعد{' '}
                <span className="text-[#C4121A] [text-shadow:0_0_28px_rgba(196,18,26,0.45)]">الآن</span>
              </h1>
              <p className="section-desc">اختر الخدمة المناسبة وأكمل نموذج الحجز وسنتواصل معك لتأكيد الموعد</p>
            </div>
          </div>
        </section>

        {/* Service Selection */}
        <section className="section-sm">
          <div className="container">
            <div className="flex items-end justify-between gap-4 mb-2">
              <div>
                <p className="text-[#C4121A] text-xs font-bold tracking-wide mb-2">الخطوة 1 من 3</p>
                <h2 className="text-2xl font-black">اختر الخدمة</h2>
              </div>
              {selectedServiceIds.length > 0 && (
                <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#C4121A]/10 border border-[#C4121A]/20 text-sm text-[#F3F4F6]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#C4121A]" />
                  تم اختيار <span className="font-bold">{selectedServiceIds.length}</span> {selectedServiceIds.length === 1 ? 'خدمة' : 'خدمات'}
                </span>
              )}
            </div>
            <p className="text-[#A0A0B8] text-sm mb-6">يمكنك اختيار أكثر من خدمة.</p>

            {selectedServices.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-5">
                {selectedServices.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleService(s.id)}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.05] border border-white/[0.08] text-sm text-white hover:border-[#C4121A]/40 hover:bg-[#C4121A]/[0.06] transition-colors"
                    title="إزالة الخدمة"
                  >
                    <span>{s.name}</span>
                    <FaTimes className="text-[10px] text-[#A0A0B8]" />
                  </button>
                ))}
              </div>
            )}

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
                      className={`group text-right border rounded-2xl p-5 transition-all duration-200 ${
                        isSelected
                          ? "bg-[#141518] border-[#C4121A]/70 shadow-[0_0_0_1px_rgba(196,18,26,0.25),0_12px_30px_rgba(0,0,0,0.25)]"
                          : "bg-[#111214] border-white/[0.06] hover:border-white/[0.14] hover:bg-[#141518]"
                      }`}
                    >
                      <div className="flex items-start gap-3 mb-4">
                        <div
                          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                            isSelected ? "bg-[#C4121A]/15" : "bg-white/[0.04] group-hover:bg-white/[0.07]"
                          }`}
                        >
                          <Icon
                            className={isSelected ? "text-[#C4121A]" : "text-[#8A8A98] group-hover:text-[#B0B0BE]"}
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <span className="font-bold block leading-6">{service.name}</span>
                          {service.description && (
                            <span className="text-[#7A7A88] text-xs mt-1 block line-clamp-2 leading-5">{service.description}</span>
                          )}
                        </div>
                        <span className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 mt-0.5 transition-all ${
                          isSelected
                            ? "bg-[#C4121A] border-[#C4121A] text-white"
                            : "border-white/[0.18] text-transparent group-hover:border-white/[0.3]"
                        }`}>
                          <svg viewBox="0 0 12 12" className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="1.8">
                            <path d="M2.2 6.2 4.8 8.7 9.8 3.4" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-3 border-t border-white/[0.05]">
                        {price ? (
                          <span className="text-[#E7E7EA] font-bold text-sm">{price}</span>
                        ) : (
                          <span className="text-[#7A7A88] text-sm">حسب المقاس</span>
                        )}
                        {duration ? (
                          <span className="text-[#7A7A88] text-xs flex items-center gap-1.5">
                            <FaClock className="text-[10px]" />
                            {duration}
                          </span>
                        ) : <span />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {errors.service && (
              <p className="text-[#EF4444] text-sm mt-3 flex items-center gap-1.5">
                <FaExclamationTriangle className="text-xs" />
                {errors.service}
              </p>
            )}

            {stage === "services" && (
              <div className="mt-8 flex justify-end">
                <button
                  type="button"
                  onClick={handleContinue}
                  className="btn-primary btn-lg inline-flex items-center gap-2"
                >
                  متابعة وتأكيد الحجز
                  <FaCheckCircle className="text-sm" />
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Branch Selection */}
        {stage === "branch" && (
          <section className="section-sm">
            <div className="container max-w-3xl">
              <div className="flex items-end justify-between gap-4 mb-2">
                <div>
                  <p className="text-[#C4121A] text-xs font-bold tracking-wide mb-2">الخطوة 2 من 3</p>
                  <h2 className="text-2xl font-black">اختر الفرع</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setStage("services")}
                  className="text-sm font-bold text-[#A0A0B8] hover:text-white transition-colors"
                >
                  السابق
                </button>
              </div>
              <p className="text-[#A0A0B8] text-sm mb-6">اختر الفرع الذي تود إتمام الحجز فيه.</p>

              {siteInfo.branches.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-icon">
                    <FaMapMarkerAlt className="text-2xl" />
                  </div>
                  <h3 className="empty-state-title">لا توجد فروع مسجلة حالياً</h3>
                  <p className="text-[#6B6B80] text-sm mt-2">يرجى التواصل مع الإدارة.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {siteInfo.branches.map((branch, i) => (
                    <button
                      key={`${branch.name}-${i}`}
                      type="button"
                      onClick={() => chooseBranch(branch.name)}
                      className="group flex items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#111214] p-5 text-right transition-all hover:border-[#C4121A]/50 hover:bg-[#141518]"
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-[#C4121A]/10 flex items-center justify-center shrink-0">
                          <FaMapMarkerAlt className="text-[#C4121A]" />
                        </span>
                        <span className="font-bold truncate">{branch.name}</span>
                      </span>
                      <FaCheckCircle className="text-[#C4121A] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* Booking Form */}
        {stage === "details" && (
          <section className="section-sm">
            <div className="container max-w-3xl">
              <div className="flex items-end justify-between gap-4 mb-2">
                <div>
                  <p className="text-[#C4121A] text-xs font-bold tracking-wide mb-2">الخطوة 3 من 3</p>
                  <h2 className="text-2xl font-black">بيانات التواصل</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setStage("branch")}
                  className="text-sm font-bold text-[#A0A0B8] hover:text-white transition-colors"
                >
                  تغيير الفرع
                </button>
              </div>
              <p className="text-[#A0A0B8] text-sm mb-4">أدخل بياناتك وسنتواصل معك لتأكيد الموعد.</p>

              {selectedBranch && (
                <div className="inline-flex items-center gap-2 rounded-full bg-[#C4121A]/10 border border-[#C4121A]/20 px-3 py-1.5 text-sm mb-6">
                  <FaMapMarkerAlt className="text-[#C4121A] text-xs" />
                  <span className="text-[#A0A0B8]">الفرع المختار:</span>
                  <span className="font-bold text-white">{selectedBranch}</span>
                </div>
              )}

              {error && (
                <div className="flex items-center gap-3 p-4 bg-[#EF4444]/10 border border-[#EF4444]/30 rounded-xl mb-6">
                  <FaExclamationTriangle className="text-[#EF4444] shrink-0" />
                  <p className="text-[#F87171] text-sm">{error}</p>
                </div>
              )}

              <form onSubmit={handleSubmit} className="card p-6 sm:p-8 space-y-6" autoComplete="off">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <label className="label">
                      <FaUser className="inline ml-1 text-xs" />
                      الاسم الكامل <span className="text-[#C4121A]">*</span>
                    </label>
                    <input
                      type="text"
                      name="customerName"
                      value={formData.customerName}
                      onChange={handleChange}
                      className={`input ${errors.customerName ? '!border-[#EF4444]/50' : ''}`}
                      placeholder="مثال: محمد أحمد"
                      maxLength={60}
                      autoComplete="off"
                    />
                    {errors.customerName && (
                      <p className="error-text">{errors.customerName}</p>
                    )}
                  </div>
                  <div>
                    <label className="label">
                      <FaPhone className="inline ml-1 text-xs" />
                      رقم الجوال <span className="text-[#C4121A]">*</span>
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
                      autoComplete="off"
                      dir="ltr"
                    />
                    {errors.customerPhone && (
                      <p className="error-text">{errors.customerPhone}</p>
                    )}
                  </div>
                </div>

                <div className="rounded-xl bg-white/[0.03] border border-white/[0.06] px-4 py-3">
                  <p className="text-[#A0A0B8] text-xs leading-6">
                    سيتم إكمال تفاصيل السيارة والموعد من قبل الفريق عند التواصل معك.
                  </p>
                </div>

                <div className="pt-1">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="btn-primary btn-lg w-full sm:w-auto sm:min-w-[220px] flex items-center justify-center gap-2"
                  >
                    {submitting ? (
                      <>
                        <FaSpinner className="animate-spin" />
                        جاري الإرسال...
                      </>
                    ) : (
                      "متابعة"
                    )}
                  </button>
                </div>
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
              {selectedBranch && (
                <div className="flex items-start justify-between gap-4">
                  <span className="text-[#6B6B80] shrink-0">الفرع</span>
                  <span className="font-bold text-white text-left">{selectedBranch}</span>
                </div>
              )}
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
