"use server";

import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin } from "@/lib/auth";
import { branchScope } from "@/lib/branch";
import { getActionUser } from "@/lib/action-auth";
import { isArabicTextOrNull, ARABIC_ONLY_ERROR } from "@/lib/arabic-text";
import { createNotificationsForRole } from "@/app/actions/notifications";
import type {
  Referral,
  ReferralWithServices,
  PaginatedResult,
  ReferralFilters,
  SortConfig,
  ReferralStatus,
} from "@/lib/types";

const MAX_PER_PAGE = 50;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ============================================================
// HELPERS
// ============================================================

function isValidUUID(value: string): boolean {
  return UUID_REGEX.test(value);
}

function sanitizeSearch(input: string): string {
  return input.replace(/[%_]/g, "").trim();
}

function parsePagination(page: unknown, per_page: unknown) {
  const p = typeof page === "number" && page > 0 ? Math.floor(page) : 1;
  const pp =
    typeof per_page === "number" && per_page > 0
      ? Math.min(Math.floor(per_page), MAX_PER_PAGE)
      : 20;
  const from = (p - 1) * pp;
  const to = from + pp - 1;
  return { page: p, per_page: pp, from, to };
}

function generateReferralCode(): string {
  const now = new Date();
  const year = now.getFullYear().toString().slice(-4);
  const rand = Math.floor(100000 + Math.random() * 900000).toString();
  return `REF-${year}-${rand}`;
}

async function getDealerIdForUser(userId: string): Promise<string | null> {
  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from("dealers")
    .select("id")
    .eq("user_id", userId)
    .eq("is_active", true)
    .maybeSingle();
  return data?.id || null;
}

/** The partner's branch — referrals inherit it so branch staff can see them. */
async function getDealerBranchForUser(userId: string): Promise<string | null> {
  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from("dealers")
    .select("branch_id")
    .eq("user_id", userId)
    .eq("is_active", true)
    .maybeSingle();
  return data?.branch_id || null;
}

const REFERRAL_SORT_FIELDS = [
  "created_at",
  "customer_name",
  "status",
  "updated_at",
];

function safeSortField(field: string, allowed: string[]): string {
  return allowed.includes(field) ? field : "created_at";
}

async function writeAuditLog(
  userId: string,
  action: string,
  resourceType: string,
  resourceId: string,
  newValues: Record<string, unknown>,
  branchId?: string | null,
  oldValues?: Record<string, unknown>
): Promise<void> {
  try {
    const admin = getSupabaseAdmin();
    await admin.from("audit_logs").insert({
      user_id: userId,
      action,
      resource_type: resourceType,
      resource_id: resourceId,
      new_values: newValues,
      old_values: oldValues || null,
      branch_id: branchId ?? null,
    });
  } catch (auditError) {
    console.error("Audit log write failed (non-critical):", auditError);
  }
}

// ============================================================
// DEALER ACTIONS
// ============================================================

export type VehicleSize = 'small' | 'medium' | 'large';

export async function createReferral(input: {
  customer_name: string;
  customer_phone: string;
  car_make?: string;
  car_model?: string;
  car_year?: number;
  car_color?: string;
  vin: string;
  plate_number: string;
  size?: VehicleSize;
  offer_id?: string;
  service_ids?: string[];
  primary_service_index?: number;
  notes?: string;
}): Promise<{
  success: boolean;
  referral?: Referral;
  referral_code?: string;
  error?: string;
}> {
  try {
    const supabase = await createClient();
    const user = await getActionUser();

    if (!user) {
      return { success: false, error: "يجب تسجيل الدخول" };
    }

    const dealerId = await getDealerIdForUser(user.id);
    if (!dealerId) {
      return { success: false, error: "لا يوجد حساب شريك مرتبط بحسابك" };
    }
    const referralBranchId = await getDealerBranchForUser(user.id);

    if (!input.customer_name || input.customer_name.trim().length < 2) {
      return { success: false, error: "اسم العميل مطلوب (حرفين على الأقل)" };
    }
    if (input.customer_name.trim().length > 200) {
      return { success: false, error: "اسم العميل طويل جداً" };
    }
    if (
      !input.customer_phone ||
      input.customer_phone.replace(/[^0-9]/g, "").length < 5
    ) {
      return { success: false, error: "رقم هاتف العميل غير صحيح" };
    }
    if (input.customer_phone.replace(/[^0-9]/g, "").length > 10) {
      return { success: false, error: "رقم الجوال يجب ألا يتجاوز 10 أرقام" };
    }
    if (input.car_year !== undefined && input.car_year !== null) {
      const y = input.car_year;
      if (y < 1900 || y > new Date().getFullYear() + 1) {
        return { success: false, error: "سنة الصنع غير صحيحة" };
      }
    }
    // Car fields: Arabic letters and spaces only (no digits, no dashes).
    if (
      !isArabicTextOrNull(input.car_make) ||
      !isArabicTextOrNull(input.car_model) ||
      !isArabicTextOrNull(input.car_color)
    ) {
      return { success: false, error: ARABIC_ONLY_ERROR };
    }

    // Vehicle serial (staging only): mandatory, digits, up to 32 characters — same rule as vehicles.vin.
    const vin = input.vin?.trim() || "";
    if (!vin) {
      return { success: false, error: "الرقم التسلسلي مطلوب" };
    }
    if (!/^[0-9]+$/.test(vin) || vin.length > 32) {
      return { success: false, error: "الرقم التسلسلي يقبل أرقاماً فقط (32 حرفاً كحد أقصى)" };
    }

    // Plate: exactly 3 Arabic letters + 1-4 digits (Saudi private plate).
    const plateRaw = input.plate_number?.trim() || "";
    if (!plateRaw) {
      return { success: false, error: "رقم اللوحة مطلوب" };
    }
    const plateArabicLetters = plateRaw.replace(/[\u064B-\u065F\u0670]/g, "").match(/[\u0621-\u064A]/g) || [];
    const plateDigits = plateRaw.match(/[0-9\u0660-\u0669]/g) || [];
    const plateDigitCount = plateDigits
      .map((d) => (/[0-9]/.test(d) ? d : String("\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669".indexOf(d))))
      .join("");
    if (plateArabicLetters.length !== 3 || !/^[0-9]{1,4}$/.test(plateDigitCount)) {
      return {
        success: false,
        error: "رقم اللوحة غير صحيح (3 حروف عربية + 1-4 أرقام)",
      };
    }
    const plate_number = plateArabicLetters.join("") + " " + plateDigitCount;

    const size =
      input.size === 'small' || input.size === 'medium' || input.size === 'large'
        ? input.size
        : null;

    // Validate offer_id exists if provided
    if (input.offer_id && isValidUUID(input.offer_id)) {
      const admin = getSupabaseAdmin();
      const { data: offer } = await admin
        .from("offers")
        .select("id, is_active")
        .eq("id", input.offer_id)
        .maybeSingle();
      if (!offer) {
        return { success: false, error: "العرض المحدد غير موجود" };
      }
      if (!offer.is_active) {
        return { success: false, error: "العرض المحدد غير نشط" };
      }
    } else if (input.offer_id) {
      return { success: false, error: "معرف العرض غير صحيح" };
    }

    // Validate service_ids exist if provided
    if (input.service_ids && input.service_ids.length > 0) {
      const admin = getSupabaseAdmin();
      const { data: services } = await admin
        .from("services")
        .select("id")
        .in("id", input.service_ids);
      if (!services || services.length !== input.service_ids.length) {
        return { success: false, error: "بعض الخدمات المحددة غير موجودة" };
      }
    }

    let referralCode = generateReferralCode();
    let attempts = 0;
    while (attempts < 5) {
      const { data: existing } = await supabase
        .from("referrals")
        .select("id")
        .eq("referral_code", referralCode)
        .maybeSingle();
      if (!existing) break;
      referralCode = generateReferralCode();
      attempts++;
    }

    const normalizedPhone = input.customer_phone.replace(/[^0-9]/g, "");

    const payload: Record<string, unknown> = {
      referral_code: referralCode,
      dealer_id: dealerId,
      branch_id: referralBranchId,
      customer_name: input.customer_name.trim(),
      customer_phone: normalizedPhone,
      car_make: input.car_make?.trim() || null,
      car_model: input.car_model?.trim() || null,
      car_year: input.car_year || null,
      car_color: input.car_color?.trim() || null,
      vin,
      plate_number,
      ...(size ? { size } : {}),
      offer_id: input.offer_id || null,
      status: "created",
      notes: input.notes?.trim() || null,
      is_active: true,
    };

    let { data: referral, error: insertError } = await supabase
      .from("referrals")
      .insert(payload)
      .select()
      .single();

    // Migration 059 not applied yet: the serial is mandatory, so do not drop it.
    if (insertError?.code === "42703") {
      if (insertError.message?.includes("branch_id")) {
        return { success: false, error: "تعذر حفظ فرع الإحالة، يرجى تنفيذ ترحيل قاعدة البيانات 061" };
      }
      if (insertError.message?.includes("plate_number")) {
        return { success: false, error: "تعذر حفظ رقم اللوحة، يرجى تنفيذ ترحيل قاعدة البيانات 060" };
      }
      return { success: false, error: "تعذر حفظ الرقم التسلسلي، يرجى تنفيذ ترحيل قاعدة البيانات 059" };
    }

    if (insertError) {
      if (insertError.code === "23505") {
        return { success: false, error: "رقم الإحالة موجود بالفعل، يرجى المحاولة مرة أخرى" };
      }
      console.error("createReferral DB error:", insertError.message);
      return { success: false, error: "حدث خطأ أثناء إنشاء الإحالة" };
    }

    // Insert referral_services (bypass RLS via admin client). If the partner
    // did not pick services, pick the first active service so the auto-created
    // booking (and percentage commissions) always have a primary service.
    const admin = getSupabaseAdmin();
    let serviceIds = (input.service_ids || []).filter(Boolean);
    if (serviceIds.length === 0) {
      const { data: activeServices } = await admin
        .from("services")
        .select("id")
        .eq("is_active", true)
        .order("created_at", { ascending: true })
        .limit(1);
      serviceIds = (activeServices || []).map(s => s.id);
    }
    if (serviceIds.length > 0) {
      const primaryIdx = Math.min(
        Math.max(input.primary_service_index ?? 0, 0),
        serviceIds.length - 1,
      );
      const serviceRows = serviceIds.map((sid, idx) => ({
        referral_id: referral.id,
        service_id: sid,
        is_primary: idx === primaryIdx,
      }));

      const { error: rsError } = await admin
        .from("referral_services")
        .insert(serviceRows);

      if (rsError) {
        console.error("createReferral services insert error:", rsError.message);
      }
    }

    // A referral is a first-class booking in /admin/bookings from the moment
    // the partner submits it. Vehicle identity is NOT created here: the serial
    // is staging data until the booking enters service (in_progress), where
    // vehicles_by_serial links an existing car or registers one car once.
    try {
      let { data: customer } = await admin
        .from("customers")
        .select("id")
        .eq("phone", normalizedPhone)
        .maybeSingle();

      if (!customer) {
        const created = await admin
          .from("customers")
          .insert({
            full_name: input.customer_name.trim(),
            phone: normalizedPhone,
            source: "referral",
            referred_by_dealer_id: dealerId,
          })
          .select("id")
          .single();
        customer = created.data;
      }

      const primaryServiceId =
        serviceIds[
          Math.min(Math.max(input.primary_service_index ?? 0, 0), serviceIds.length - 1)
        ];
      if (customer?.id && primaryServiceId) {
        const { data: booking, error: bookingError } = await admin
          .from("bookings")
          .insert({
            customer_id: customer.id,
            vehicle_id: null,
            service_id: primaryServiceId,
            status: "new",
            referral_id: referral.id,
            source: "referral",
            customer_notes: input.notes?.trim() || null,
            created_by: null,
          })
          .select("id")
          .single();

        if (bookingError || !booking) {
          console.error("createReferral auto-booking error:", bookingError?.message);
        } else {
          // Extra services chosen by the partner are stored as booking items.
          const extraIds = serviceIds.filter((_, idx) => idx !== (input.primary_service_index ?? 0));
          if (extraIds.length > 0) {
            const { data: extraServices } = await admin
              .from("services")
              .select("id, base_price")
              .in("id", extraIds);
            const items = (extraServices || []).map(s => ({
              booking_id: booking.id,
              service_id: s.id,
              quantity: 1,
              unit_price: Number(s.base_price) || 0,
              total: Number(s.base_price) || 0,
            }));
            if (items.length > 0) {
              await admin.from("booking_items").insert(items);
            }
          }
          await admin.from("booking_status_history").insert({
            booking_id: booking.id,
            old_status: null,
            new_status: "new",
            notes: `تم إنشاء الحجز من الإحالة ${referralCode}`,
          });
          await admin.from("referrals").update({ customer_id: customer.id }).eq("id", referral.id);
        }
      }
    } catch (bookingErr) {
      console.error("createReferral auto-booking exception:", bookingErr);
    }

    // Audit log
    await writeAuditLog(user.id, "referral_created", "referrals", referral.id, {
      referral_code: referralCode,
      customer_name: input.customer_name.trim(),
      dealer_id: dealerId,
      offer_id: input.offer_id || null,
      vin: vin || null,
      plate_number: plate_number || null,
      size: size || null,
    }, referralBranchId);

    createNotificationsForRole('referrals', 'read', 'referral_created', 'إحالة جديدة', `تم إنشاء إحالة ${referralCode}`, 'referrals', referral.id).catch(() => {});

    return { success: true, referral, referral_code: referralCode };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "UNKNOWN";
    console.error("createReferral unexpected error:", msg);
    return { success: false, error: "حدث خطأ غير متوقع" };
  }
}

export async function getMyReferrals(
  filters: ReferralFilters = {},
  sort: SortConfig = { field: "created_at", direction: "desc" },
  page: number = 1,
  per_page: number = 20
): Promise<PaginatedResult<ReferralWithServices>> {
  try {
    const supabase = await createClient();
    const user = await getActionUser();

    if (!user) {
      return { data: [], total: 0, page: 1, per_page: 20, total_pages: 0 };
    }

    const dealerId = await getDealerIdForUser(user.id);
    if (!dealerId) {
      return { data: [], total: 0, page: 1, per_page: 20, total_pages: 0 };
    }

    const { page: p, per_page: pp, from, to } = parsePagination(page, per_page);

    let query = supabase
      .from("referrals")
      .select("*, referral_services:referral_services(*)", { count: "exact" });

    query = query.eq("dealer_id", dealerId);

    if (filters.search) {
      const s = sanitizeSearch(filters.search);
      if (s.length > 0) {
        query = query.or(
          `customer_name.ilike.%${s}%,customer_phone.ilike.%${s}%,referral_code.ilike.%${s}%`
        );
      }
    }
    if (filters.status) {
      query = query.eq("status", filters.status);
    }

    const sortField = safeSortField(sort.field, REFERRAL_SORT_FIELDS);
    query = query.order(sortField, { ascending: sort.direction === "asc" });
    query = query.range(from, to);

    const { data, count, error } = await query;

    if (error) {
      console.error("getMyReferrals error:", error.message);
      return { data: [], total: 0, page: p, per_page: pp, total_pages: 0 };
    }

    return {
      data: (data || []) as ReferralWithServices[],
      total: count || 0,
      page: p,
      per_page: pp,
      total_pages: Math.ceil((count || 0) / pp),
    };
  } catch (e) {
    console.error("getMyReferrals unexpected error:", e);
    return { data: [], total: 0, page: 1, per_page: 20, total_pages: 0 };
  }
}

export async function getMyReferralStats(): Promise<{
  total: number;
  created: number;
  contacted: number;
  redeemed: number;
  completed: number;
  cancelled: number;
}> {
  try {
    const supabase = await createClient();
    const user = await getActionUser();
    if (!user) {
      return { total: 0, created: 0, contacted: 0, redeemed: 0, completed: 0, cancelled: 0 };
    }

    const dealerId = await getDealerIdForUser(user.id);
    if (!dealerId) {
      return { total: 0, created: 0, contacted: 0, redeemed: 0, completed: 0, cancelled: 0 };
    }

    // HEAD counts: no row payload is transferred, unlike selecting every status.
    const STATUSES = ["created", "contacted", "redeemed", "completed", "cancelled"] as const;
    const results = await Promise.all([
      ...STATUSES.map((status) =>
        supabase
          .from("referrals")
          .select("*", { count: "exact", head: true })
          .eq("dealer_id", dealerId)
          .eq("status", status)
      ),
      supabase
        .from("referrals")
        .select("*", { count: "exact", head: true })
        .eq("dealer_id", dealerId),
    ]);

    return {
      total: results[STATUSES.length].count || 0,
      created: results[0].count || 0,
      contacted: results[1].count || 0,
      redeemed: results[2].count || 0,
      completed: results[3].count || 0,
      cancelled: results[4].count || 0,
    };
  } catch {
    return { total: 0, created: 0, contacted: 0, redeemed: 0, completed: 0, cancelled: 0 };
  }
}

// ============================================================
// STAFF / ADMIN ACTIONS
// ============================================================

export async function getReferrals(
  filters: ReferralFilters = {},
  sort: SortConfig = { field: "created_at", direction: "desc" },
  page: number = 1,
  per_page: number = 20
): Promise<PaginatedResult<ReferralWithServices>> {
  try {
    const supabase = await createClient();
    const user = await getActionUser();

    if (!user) {
      return { data: [], total: 0, page: 1, per_page: 20, total_pages: 0 };
    }

    if (!user.permissions.includes("referrals:read")) {
      return { data: [], total: 0, page: 1, per_page: 20, total_pages: 0 };
    }

    const branchId = branchScope(user);
    const { page: p, per_page: pp, from, to } = parsePagination(page, per_page);

    let query = supabase.from("referrals").select(
      `*,
       referral_services:referral_services(*),
       dealer:dealers(business_name, phone)`,
      { count: "exact" }
    );

    if (branchId) query = query.eq("branch_id", branchId);

    if (filters.search) {
      const s = sanitizeSearch(filters.search);
      if (s.length > 0) {
        query = query.or(
          `customer_name.ilike.%${s}%,customer_phone.ilike.%${s}%,referral_code.ilike.%${s}%`
        );
      }
    }
    if (filters.status) {
      query = query.eq("status", filters.status);
    }
    if (filters.dealer_id && isValidUUID(filters.dealer_id)) {
      query = query.eq("dealer_id", filters.dealer_id);
    }

    const sortField = safeSortField(sort.field, REFERRAL_SORT_FIELDS);
    query = query.order(sortField, { ascending: sort.direction === "asc" });
    query = query.range(from, to);

    const { data, count, error } = await query;

    if (error) {
      console.error("getReferrals error:", error.message);
      return { data: [], total: 0, page: p, per_page: pp, total_pages: 0 };
    }

    return {
      data: (data || []) as ReferralWithServices[],
      total: count || 0,
      page: p,
      per_page: pp,
      total_pages: Math.ceil((count || 0) / pp),
    };
  } catch (e) {
    console.error("getReferrals unexpected error:", e);
    return { data: [], total: 0, page: 1, per_page: 20, total_pages: 0 };
  }
}

// ============================================================
// REDEMPTION — Dedicated secure flow
// ============================================================

export async function redeemReferral(
  referralId: string
): Promise<{ success: boolean; error?: string }> {
  // Single source of truth: the linked booking's status drives the referral.
  void referralId;
  return { success: false, error: "تُحدَّث حالة الإحالة تلقائياً من حالة الحجز في إدارة الحجوزات" };
}

// ============================================================
// STATUS UPDATE — driven exclusively by the linked booking
// ============================================================

export async function updateReferralStatus(
  referralId: string,
  newStatus: ReferralStatus
): Promise<{ success: boolean; error?: string }> {
  void referralId;
  void newStatus;
  return { success: false, error: "تُحدَّث حالة الإحالة تلقائياً من حالة الحجز في إدارة الحجوزات" };
}

export async function getReferral(
  referralId: string
): Promise<ReferralWithServices | null> {
  try {
    const supabase = await createClient();
    const user = await getActionUser();

    if (!user) return null;

    if (!isValidUUID(referralId)) return null;

    const branchId = branchScope(user);
    let query = supabase
      .from("referrals")
      .select(
        `*,
         referral_services:referral_services(*, service:services(name, base_price)),
         dealer:dealers(business_name, phone)`
      )
      .eq("id", referralId);
    if (branchId) query = query.eq("branch_id", branchId);

    const { data, error } = await query.single();

    if (error || !data) return null;

    return data as ReferralWithServices;
  } catch {
    return null;
  }
}

// ============================================================
// CONVERTIBLE REFERRALS (for creating a booking from a referral)
// ============================================================

export interface ConvertibleReferral {
  id: string;
  referral_code: string;
  customer_name: string;
  customer_phone: string;
  car_make: string | null;
  car_model: string | null;
  car_year: number | null;
  car_color: string | null;
  vin: string | null;
  plate_number: string | null;
  size: VehicleSize | null;
  status: string;
  dealer_name: string | null;
  created_at: string;
}

export async function getConvertibleReferrals(search?: string): Promise<{
  success: boolean;
  data?: ConvertibleReferral[];
  error?: string;
}> {
  try {
    const user = await getActionUser();
    if (!user) return { success: false, error: "يجب تسجيل الدخول" };
    if (!user.permissions.includes("bookings:create")) {
      return { success: false, error: "ليس لديك صلاحية" };
    }

    const branchId = branchScope(user);
    const admin = getSupabaseAdmin();
    const clean = sanitizeSearch(search || "");
    let query = admin
      .from("referrals")
      .select("id, referral_code, dealer_id, customer_name, customer_phone, car_make, car_model, car_year, car_color, vin, plate_number, size, status, is_active, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (branchId) query = query.eq("branch_id", branchId);

    if (clean) {
      query = query.or(`referral_code.ilike.%${clean}%,customer_name.ilike.%${clean}%,customer_phone.ilike.%${clean}%`);
    }
    const initial = await query;
    let rows: any[] | null = initial.data;
    let error = initial.error;
    // Migration 059 not applied yet.
    if (error) {
      let retryQuery = admin
        .from("referrals")
        .select("id, referral_code, dealer_id, customer_name, customer_phone, car_make, car_model, car_year, car_color, status, is_active, created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      if (branchId) retryQuery = retryQuery.eq("branch_id", branchId);
      const retry = await retryQuery;
      rows = retry.data;
      error = retry.error;
    }
    if (error) return { success: false, error: "تعذر جلب الإحالات" };

    const { data: booked } = await admin.from("bookings").select("referral_id").not("referral_id", "is", null);
    const bookedIds = new Set((booked || []).map(b => b.referral_id));

    const dealerIds = [...new Set((rows || []).map(r => r.dealer_id).filter(Boolean))] as string[];
    const { data: dealers } = dealerIds.length
      ? await admin.from("dealers").select("id, business_name").in("id", dealerIds)
      : { data: [] };
    const dealerNames: Record<string, string> = {};
    for (const d of dealers || []) dealerNames[d.id] = d.business_name;

    const data: ConvertibleReferral[] = (rows || [])
      .filter(r => r.is_active && !["cancelled", "expired"].includes(r.status) && !bookedIds.has(r.id))
      .map(r => ({
        id: r.id,
        referral_code: r.referral_code,
        customer_name: r.customer_name,
        customer_phone: r.customer_phone,
        car_make: r.car_make ?? null,
        car_model: r.car_model ?? null,
        car_year: r.car_year ?? null,
        car_color: r.car_color ?? null,
        vin: (r as { vin?: string | null }).vin ?? null,
        plate_number: (r as { plate_number?: string | null }).plate_number ?? null,
        size: (r as { size?: VehicleSize | null }).size ?? null,
        status: r.status,
        dealer_name: r.dealer_id ? dealerNames[r.dealer_id] || null : null,
        created_at: r.created_at,
      }));

    return { success: true, data };
  } catch {
    return { success: false, error: "حدث خطأ غير متوقع" };
  }
}

// ============================================================
// ADMIN: ALL REGISTERED PARTNERS + THEIR REFERRAL COUNTS & CUSTOMERS
// ============================================================

export interface DealerReferralCustomer {
  id: string;
  referral_code: string;
  customer_name: string;
  customer_phone: string;
  car_make: string | null;
  car_model: string | null;
  car_year: number | null;
  car_color: string | null;
  vin: string | null;
  plate_number: string | null;
  size: VehicleSize | null;
  status: string;
  notes: string | null;
  created_at: string;
}

export interface DealerReferralSummary {
  id: string;
  business_name: string;
  phone: string | null;
  email: string | null;
  status: string | null;
  is_active: boolean;
  total: number;
  created: number;
  contacted: number;
  redeemed: number;
  completed: number;
  cancelled: number;
  expired: number;
  customers: DealerReferralCustomer[];
}

export async function getDealerReferralSummary(): Promise<{
  success: boolean;
  data?: DealerReferralSummary[];
  error?: string;
}> {
  try {
    const user = await getActionUser();
    if (!user) return { success: false, error: "يجب تسجيل الدخول" };
    if (!user.permissions.includes("referrals:read")) {
      return { success: false, error: "ليس لديك صلاحية" };
    }

    const branchId = branchScope(user);
    const admin = getSupabaseAdmin();
    let dealersLookup = admin.from("dealers").select("id, business_name, phone, email, status, is_active").order("business_name", { ascending: true });
    let referralsLookup = admin
      .from("referrals")
      .select("id, referral_code, dealer_id, customer_name, customer_phone, car_make, car_model, car_year, car_color, vin, plate_number, size, status, notes, created_at")
      .order("created_at", { ascending: false });
    if (branchId) {
      dealersLookup = dealersLookup.eq("branch_id", branchId);
      referralsLookup = referralsLookup.eq("branch_id", branchId);
    }
    const [{ data: dealers, error: dealersError }, initial] = await Promise.all([
      dealersLookup,
      referralsLookup,
    ]);
    if (dealersError) return { success: false, error: "تعذر جلب الشركاء" };

    // Migration 059 not applied yet.
    let rows: any[] | null = initial.data;
    if (initial.error) {
      let retryQuery = admin
        .from("referrals")
        .select("id, referral_code, dealer_id, customer_name, customer_phone, car_make, car_model, car_year, car_color, status, notes, created_at")
        .order("created_at", { ascending: false });
      if (branchId) retryQuery = retryQuery.eq("branch_id", branchId);
      const retry = await retryQuery;
      rows = retry.data;
    }

    const byDealer: Record<string, DealerReferralCustomer[]> = {};
    for (const r of rows || []) {
      if (!r.dealer_id) continue;
      if (!byDealer[r.dealer_id]) byDealer[r.dealer_id] = [];
      byDealer[r.dealer_id].push({
        id: r.id,
        referral_code: r.referral_code,
        customer_name: r.customer_name,
        customer_phone: r.customer_phone,
        car_make: r.car_make ?? null,
        car_model: r.car_model ?? null,
        car_year: r.car_year ?? null,
        car_color: r.car_color ?? null,
        vin: r.vin ?? null,
        plate_number: r.plate_number ?? null,
        size: r.size ?? null,
        status: r.status,
        notes: r.notes ?? null,
        created_at: r.created_at,
      });
    }

    const summaries: DealerReferralSummary[] = (dealers || []).map(d => {
      const customers = byDealer[d.id] || [];
      const count = (status: string) => customers.filter(c => c.status === status).length;
      return {
        id: d.id,
        business_name: d.business_name,
        phone: d.phone ?? null,
        email: d.email ?? null,
        status: d.status ?? null,
        is_active: d.is_active,
        total: customers.length,
        created: count("created"),
        contacted: count("contacted"),
        redeemed: count("redeemed"),
        completed: count("completed"),
        cancelled: count("cancelled"),
        expired: count("expired"),
        customers,
      };
    });
    summaries.sort((a, b) => b.total - a.total || a.business_name.localeCompare(b.business_name, "ar"));

    return { success: true, data: summaries };
  } catch {
    return { success: false, error: "حدث خطأ غير متوقع" };
  }
}
