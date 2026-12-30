"use server";

import { createClient } from "@/lib/supabase/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { ensureBookingCustomerBranch } from "@/lib/booking-branch";

export interface BookingInput {
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  /** Primary service (first selected). Kept for backward compatibility. */
  serviceId?: string;
  /** All selected services (first = primary). */
  serviceIds?: string[];
  /** Optional — the staff member completes the visit details later. */
  preferredDate?: string;
  preferredTime?: string;
  notes?: string;
  /** Branch selected in the public booking form (maps to public.branches.name). */
  branchName?: string;
  idempotencyKey?: string;
}

export interface BookingResult {
  success: boolean;
  bookingId?: string;
  error?: string;
  message?: string;
}

function normalizePhone(phone: string): string {
  return phone.replace(/[^0-9]/g, "");
}

function normalizeServiceIds(input: BookingInput): string[] {
  const raw = Array.isArray(input.serviceIds) && input.serviceIds.length > 0
    ? input.serviceIds
    : (input.serviceId ? [input.serviceId] : []);
  return Array.from(new Set(raw.filter((id): id is string => typeof id === 'string' && id.length > 0)));
}

function validateInput(input: BookingInput): string | null {
  const name = input.customerName?.trim() || '';
  if (name.length < 2) {
    return "الاسم مطلوب (حرفين على الأقل)";
  }
  if (name.length > 60) {
    return "الاسم طويل جدًا (الحد 60 حرف)";
  }
  if (!/^[\p{Script=Arabic}\s]+$/u.test(name)) {
    return "الاسم يجب أن يكون بحروف عربية فقط (بدون أرقام أو رموز)";
  }

  const normalizedPhone = normalizePhone(input.customerPhone);
  if (!/^05\d{8}$/.test(normalizedPhone)) {
    return "رقم الجوال يجب أن يكون 10 أرقام ويبدأ بـ 05 (مثال: 05XXXXXXXX)";
  }

  // The public form carries only: name + phone + services (staff complete the rest).
  const serviceIds = normalizeServiceIds(input);
  if (serviceIds.length === 0) {
    return "يرجى اختيار خدمة واحدة على الأقل";
  }

  if (input.preferredDate) {
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(input.preferredDate)) {
      return "صيغة التاريخ غير صحيحة";
    }

    const preferredDate = new Date(input.preferredDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (preferredDate < today) {
      return "يجب أن يكون التاريخ في المستقبل";
    }
  }

  if (input.preferredTime && !/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/.test(input.preferredTime)) {
    return "الوقت المفضل غير صحيح";
  }

  if (input.customerEmail && input.customerEmail.trim()) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(input.customerEmail.trim())) {
      return "البريد الإلكتروني غير صحيح";
    }
  }

  return null;
}

export async function createBooking(
  input: BookingInput
): Promise<BookingResult> {
  try {
  // 2. Server-side validation
  const validationError = validateInput(input);
  if (validationError) {
    return { success: false, error: validationError };
  }

  const normalizedPhone = normalizePhone(input.customerPhone);
  const serviceIds = normalizeServiceIds(input);
  const primaryServiceId = serviceIds[0];
  if (!primaryServiceId) {
    return { success: false, error: "يرجى اختيار خدمة واحدة على الأقل" };
  }

  // Inactive customers cannot create new bookings (admin must reactivate first).
  const adminClient = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
  const { data: existingCustomer } = await adminClient
    .from("customers")
    .select("is_active")
    .eq("phone", normalizedPhone)
    .maybeSingle();

  if (existingCustomer && existingCustomer.is_active === false) {
    return {
      success: false,
      error: "هذا الرقم غير متاح للحجز حالياً. يرجى التواصل مع الإدارة.",
    };
  }

  // 3. Call Supabase RPC function (creates the booking with the primary service)
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("create_booking", {
    p_customer_name: input.customerName.trim(),
    p_customer_phone: normalizedPhone,
    p_customer_email: input.customerEmail?.trim() || null,
    p_service_id: primaryServiceId,
    p_preferred_date: input.preferredDate || null,
    p_preferred_time: input.preferredTime || null,
    p_notes: input.notes?.trim() || null,
    p_idempotency_key: input.idempotencyKey || null,
  });

  if (error) {
    console.error("Booking RPC error:", error);
    return {
      success: false,
      error: "حدث خطأ أثناء إنشاء الحجز. يرجى المحاولة مرة أخرى.",
    };
  }

  if (!data) {
    return {
      success: false,
      error: "حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى.",
    };
  }

  const result = data as {
    success: boolean;
    booking_id?: string;
    error?: string;
    message?: string;
  };

  if (!result.success) {
    return { success: false, error: result.error || "حدث خطأ" };
  }

  // Map the branch chosen in the public form to bookings.branch_id so branch
  // staff only see bookings belonging to their branch.
  const branchName = (input.branchName || input.notes?.replace(/^الفرع:\s*/u, '') || '').trim();
  if (result.booking_id && branchName) {
    const { data: branch } = await adminClient
      .from('branches')
      .select('id')
      .or(`name.ilike.${branchName.replace(/[,()*%]/g, '')},name.ilike.%${branchName.replace(/[,()*%]/g, '')}%`)
      .eq('is_active', true)
      .maybeSingle();
    if (branch?.id) {
      await adminClient
        .from('bookings')
        .update({ branch_id: branch.id })
        .eq('id', result.booking_id);
      await ensureBookingCustomerBranch(adminClient, result.booking_id, branch.id);
    }
  }

  // Persist extra selected services as booking_items (same pattern as admin).
  // Skip on idempotent replay so we don't duplicate items.
  const isDuplicate = typeof result.message === 'string' && result.message.includes('مسبق');
  const extraIds = serviceIds.filter((id) => id !== primaryServiceId);
  if (!isDuplicate && result.booking_id && extraIds.length > 0) {
    const { data: svcRows } = await adminClient
      .from('services')
      .select('id, base_price')
      .in('id', extraIds)
      .eq('is_active', true);

    const priceById = new Map((svcRows || []).map((s: { id: string; base_price: number | null }) => [s.id, Number(s.base_price) || 0]));
    const items = extraIds
      .filter((id) => priceById.has(id))
      .map((id) => ({
        booking_id: result.booking_id as string,
        service_id: id,
        quantity: 1,
        unit_price: priceById.get(id) ?? 0,
        total: priceById.get(id) ?? 0,
      }));

    if (items.length > 0) {
      const { error: itemsError } = await adminClient.from('booking_items').insert(items);
      if (itemsError) {
        console.error('Booking extra items insert error:', itemsError);
        // The booking itself was created successfully; don't fail the request.
      }
    }
  }

  return {
    success: true,
    bookingId: result.booking_id,
    message: result.message || "تم استلام طلب الحجز بنجاح",
  };
  } catch (err) {
    console.error("createBooking unexpected error:", err);
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, error: `حدث خطأ غير متوقع: ${msg}` };
  }
}
