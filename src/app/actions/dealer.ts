"use server";

import { createClient } from "@/lib/supabase/server";
import { getSupabaseAdmin, getCurrentUser } from "@/lib/auth";
import { branchScope } from "@/lib/branch";
import { validatePassword, generateInitialPassword } from "@/lib/password";
import { normalizeSaudiPhone, isValidSaudiPhone } from "@/lib/phone";
import type {
  Dealer,
  DealerWithStats,
  PaginatedResult,
  DealerFilters,
  SortConfig,
} from "@/lib/types";

// ============================================================
// CONSTANTS
// ============================================================

const MAX_PER_PAGE = 50;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ============================================================
// INTERNAL HELPERS
// ============================================================

function isValidUUID(value: string): boolean {
  return UUID_REGEX.test(value);
}

function normalizePhone(phone: string): string {
  return phone.replace(/[^0-9]/g, "");
}

function sanitizeSearch(input: string): string {
  return input.replace(/[%_]/g, "").trim();
}

function validateDealerInput(input: {
  business_name?: string;
  phone?: string;
  email?: string;
  address?: string;
  status?: string;
  notes?: string;
}): string | null {
  if (!input.business_name || input.business_name.trim().length < 2) {
    return "اسم النشاط مطلوب (حرفين على الأقل)";
  }
  if (input.business_name.trim().length > 200) {
    return "اسم النشاط طويل جداً (200 حرف كحد أقصى)";
  }
  if (!/[A-Za-zء-ي]/.test(input.business_name)) {
    return "اسم النشاط يجب أن يحتوي على حروف";
  }
  const phoneDigits = normalizeSaudiPhone(input.phone || "");
  if (!phoneDigits) {
    return "رقم الهاتف مطلوب";
  }
  if (!isValidSaudiPhone(phoneDigits)) {
    return "رقم هاتف سعودي غير صحيح (10 أرقام تبدأ بـ 05)";
  }
  if (!input.email || !input.email.trim()) {
    return "البريد الإلكتروني مطلوب";
  }
  if (input.email.trim().length > 254) {
    return "البريد الإلكتروني طويل جداً";
  }
  if (/[\u0621-\u064A]/.test(input.email)) {
    return "لا يُسمح بأحرف عربية في البريد الإلكتروني";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    return "البريد الإلكتروني غير صحيح";
  }
  if (input.address && input.address.trim().length > 500) {
    return "العنوان طويل جداً (500 حرف كحد أقصى)";
  }
  if (
    input.status &&
    !["active", "inactive", "suspended"].includes(input.status)
  ) {
    return "حالة الشريك غير صحيحة";
  }
  if (input.notes && input.notes.trim().length > 2000) {
    return "الملاحظات طويلة جداً (2000 حرف كحد أقصى)";
  }
  return null;
}

const DEALER_SORT_FIELDS = [
  "created_at",
  "business_name",
  "phone",
  "status",
  "updated_at",
];

// ============================================================
// AUTH + PERMISSION HELPERS
// ============================================================

type AuthenticatedUser = {
  id: string;
  email?: string;
  role_name: string;
  branch_id: string | null;
};

async function requireAuth(): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error("UNAUTHORIZED");
  }
  return {
    id: user.auth_user_id,
    email: user.email,
    role_name: user.role_name,
    branch_id: user.branch_id,
  };
}

async function requirePermission(
  userId: string,
  resource: string,
  action: string
): Promise<void> {
  // Permission check from the short-lived user cache (same source as the RPC),
  // so this costs no extra round trip after requireAuth().
  const user = await getCurrentUser();
  if (
    !user ||
    user.auth_user_id !== userId ||
    !user.permissions.includes(`${resource}:${action}`)
  ) {
    throw new Error("FORBIDDEN");
  }
}

async function assertDealerExists(
  supabase: Awaited<ReturnType<typeof createClient>>,
  dealerId: string,
  branchId?: string | null
): Promise<boolean> {
  let query = supabase
    .from("dealers")
    .select("id")
    .eq("id", dealerId);
  if (branchId) query = query.eq("branch_id", branchId);
  const { data, error } = await query.single();
  return !error && !!data;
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

function safeSortField(field: string, allowed: string[]): string {
  return allowed.includes(field) ? field : "created_at";
}

async function writeAuditLog(
  userId: string,
  action: string,
  resourceType: string,
  resourceId: string | null,
  newValues: Record<string, unknown>,
  branchId?: string | null
): Promise<void> {
  try {
    const admin = getSupabaseAdmin();
    await admin.from("audit_logs").insert({
      user_id: userId,
      action,
      resource_type: resourceType,
      resource_id: resourceId,
      new_values: newValues,
      branch_id: branchId ?? null,
    });
  } catch (auditError) {
    console.error("Audit log write failed (non-critical):", auditError);
  }
}

// ============================================================
// DEALER ACTIONS (Admin)
// ============================================================

export async function getDealers(
  filters: DealerFilters = {},
  sort: SortConfig = { field: "created_at", direction: "desc" },
  page: number = 1,
  per_page: number = 20
): Promise<PaginatedResult<DealerWithStats>> {
  try {
    const user = await requireAuth();
    await requirePermission(user.id, "dealers", "read");

    const branchId = branchScope(user);
    const supabase = await createClient();
    const { page: p, per_page: pp, from, to } = parsePagination(page, per_page);

    let query = supabase
      .from("dealers")
      .select(
        "*, referral_count:referrals(count)",
        { count: "exact" }
      );

    if (branchId) query = query.eq("branch_id", branchId);

    if (filters.search) {
      const s = sanitizeSearch(filters.search);
      if (s.length > 0) {
        query = query.or(
          `business_name.ilike.%${s}%,phone.ilike.%${s}%,email.ilike.%${s}%`
        );
      }
    }
    if (filters.status) {
      query = query.eq("status", filters.status);
    }
    if (filters.is_active !== undefined) {
      query = query.eq("is_active", filters.is_active);
    }

    const sortField = safeSortField(sort.field, DEALER_SORT_FIELDS);
    query = query.order(sortField, { ascending: sort.direction === "asc" });

    query = query.range(from, to);

    const { data, count, error } = await query;

    if (error) {
      console.error("getDealers error:", error.message);
      return { data: [], total: 0, page: p, per_page: pp, total_pages: 0 };
    }

    const total = count || 0;
    const dealers: DealerWithStats[] = (data || []).map(
      (d: Record<string, unknown>) => ({
        ...(d as Omit<Dealer, never>),
        referral_count:
          Array.isArray(d.referral_count) && d.referral_count.length > 0
            ? (d.referral_count[0] as { count: number }).count
            : 0,
      })
    );

    return {
      data: dealers,
      total,
      page: p,
      per_page: pp,
      total_pages: Math.ceil(total / pp),
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "UNKNOWN";
    if (msg === "UNAUTHORIZED" || msg === "FORBIDDEN") {
      return { data: [], total: 0, page: 1, per_page: 20, total_pages: 0 };
    }
    console.error("getDealers unexpected error:", msg);
    return { data: [], total: 0, page: 1, per_page: 20, total_pages: 0 };
  }
}

export async function getDealer(
  dealerId: string
): Promise<Dealer | null> {
  try {
    const user = await requireAuth();
    await requirePermission(user.id, "dealers", "read");

    if (!isValidUUID(dealerId)) {
      return null;
    }

    const branchId = branchScope(user);
    const supabase = await createClient();
    let query = supabase
      .from("dealers")
      .select(
        "id, user_id, business_name, phone, email, address, branch_id, status, commission_type, commission_value, notes, is_active, created_at, updated_at"
      )
      .eq("id", dealerId);
    if (branchId) query = query.eq("branch_id", branchId);

    const { data, error } = await query.single();

    if (error || !data) {
      return null;
    }
    return data;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "UNKNOWN";
    if (msg === "UNAUTHORIZED" || msg === "FORBIDDEN") {
      return null;
    }
    console.error("getDealer unexpected error:", msg);
    return null;
  }
}

export async function createDealer(input: {
  business_name: string;
  phone: string;
  email: string;
  password: string;
  address?: string;
  status?: string;
  notes?: string;
  branch_id?: string;
}): Promise<{
  success: boolean;
  dealer?: Dealer;
  initialPassword?: string;
  error?: string;
}> {
  try {
    const user = await requireAuth();
    await requirePermission(user.id, "dealers", "create");

    // Branch rule: a branch manager always creates the dealer inside his own
    // branch; super_admin must pick the branch explicitly.
    let branchId: string | null = null;
    if (user.role_name === "super_admin") {
      branchId = input.branch_id?.trim() || null;
      if (!branchId || !UUID_REGEX.test(branchId)) {
        return { success: false, error: "حدد فرع الوكيل" };
      }
      const { data: branch } = await getSupabaseAdmin().from("branches").select("id").eq("id", branchId).maybeSingle();
      if (!branch) {
        return { success: false, error: "الفرع غير موجود" };
      }
    } else {
      branchId = user.branch_id;
      if (!branchId) {
        return { success: false, error: "لا يوجد فرع مرتبط بحسابك" };
      }
    }

    const validationError = validateDealerInput(input);
    if (validationError) {
      return { success: false, error: validationError };
    }

    const email = input.email.trim();
    // Auto-generate when the admin leaves the field empty (new partner flow).
    const password = input.password?.trim() || generateInitialPassword();
    const passwordError = validatePassword(password);
    if (passwordError) {
      return { success: false, error: passwordError };
    }

    const admin = getSupabaseAdmin();
    const supabase = await createClient();
    const normalizedPhone = normalizePhone(input.phone);

    // Email must be unique across dealers so each partner has their own login.
    const { data: existingDealer } = await admin
      .from("dealers")
      .select("id")
      .ilike("email", email)
      .maybeSingle();
    if (existingDealer) {
      return { success: false, error: "هذا البريد الإلكتروني مسجل لشريك آخر" };
    }

    // Also reject staff emails: both share one Auth account, which would
    // break roles (staff lookup wins) and overwrite the other password.
    const { data: existingStaff } = await admin
      .from("staff")
      .select("id")
      .ilike("email", email)
      .maybeSingle();
    if (existingStaff) {
      return {
        success: false,
        error: "هذا البريد مستخدم لحساب موظف استخدم بريداً آخر",
      };
    }

    // Link an existing Auth account or create one so the partner can log in
    // directly at /partner-login with this email and password.
    const { data: usersData, error: usersError } = await admin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    if (usersError) {
      return { success: false, error: "تعذّر التحقق من حسابات الدخول" };
    }
    const existingAuthUser = usersData.users.find(
      (u) => u.email && u.email.toLowerCase() === email.toLowerCase()
    );

    let authUserId: string;
    let initialPassword: string | undefined;
    let createdAuthUser = false;

    if (existingAuthUser) {
      authUserId = existingAuthUser.id;
      const { error: pwError } = await admin.auth.admin.updateUserById(authUserId, {
        password,
        email_confirm: true,
        user_metadata: { ...(existingAuthUser.user_metadata || {}), must_change_password: true },
      });
      if (pwError) {
        return { success: false, error: "تعذّر تعيين كلمة مرور لحساب الدخول" };
      }
      initialPassword = password;
    } else {
      const { data: createdAuth, error: authError } =
        await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { business_name: input.business_name.trim(), role: "dealer", must_change_password: true },
        });
      if (authError || !createdAuth.user) {
        return { success: false, error: "تعذّر إنشاء حساب دخول للشريك" };
      }
      authUserId = createdAuth.user.id;
      createdAuthUser = true;
      initialPassword = password;
    }

    const { data, error } = await supabase
      .from("dealers")
      .insert({
        user_id: authUserId,
        business_name: input.business_name.trim(),
        phone: normalizedPhone,
        email,
        address: input.address?.trim() || null,
        branch_id: branchId,
        status: input.status || "active",
        notes: input.notes?.trim() || null,
        is_active: true,
      })
      .select(
        "id, user_id, business_name, phone, email, address, branch_id, status, commission_type, commission_value, notes, is_active, created_at, updated_at"
      )
      .single();

    if (error) {
      if (!createdAuthUser) {
        await admin.auth.admin.deleteUser(authUserId).catch(() => {});
      }
      if (error.code === "23505") {
        return { success: false, error: "رقم الهاتف أو البريد مسجل مسبقاً" };
      }
      console.error("createDealer DB error:", error.message);
      return { success: false, error: "حدث خطأ أثناء إنشاء الشريك" };
    }

    await writeAuditLog(user.id, "dealer_created", "dealers", data.id, {
      business_name: data.business_name,
      email,
      phone: data.phone,
      status: data.status,
    }, branchId);

    return { success: true, dealer: data, initialPassword };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "UNKNOWN";
    if (msg === "UNAUTHORIZED") {
      return { success: false, error: "غير مصرح" };
    }
    if (msg === "FORBIDDEN") {
      return { success: false, error: "ليس لديك صلاحية" };
    }
    console.error("createDealer unexpected error:", msg);
    return { success: false, error: "حدث خطأ غير متوقع" };
  }
}

export async function updateDealer(
  dealerId: string,
  input: {
    business_name?: string;
    phone?: string;
    email?: string;
    password?: string;
    address?: string;
    status?: string;
    notes?: string;
    is_active?: boolean;
    branch_id?: string;
  }
): Promise<{
  success: boolean;
  dealer?: Dealer;
  initialPassword?: string;
  error?: string;
}> {
  try {
    const user = await requireAuth();
    await requirePermission(user.id, "dealers", "update");

    if (!isValidUUID(dealerId)) {
      return { success: false, error: "معرف الشريك غير صحيح" };
    }

    const branchId = branchScope(user);
    const supabase = await createClient();
    const admin = getSupabaseAdmin();

    // Load the current row so required fields stay valid even on partial updates.
    const { data: current } = await supabase
      .from("dealers")
      .select("id, user_id, business_name, phone, email, status, branch_id")
      .eq("id", dealerId)
      .maybeSingle();
    if (!current || (branchId && current.branch_id !== branchId)) {
      return { success: false, error: "الشريك غير موجود" };
    }

    const mergedEmail = input.email !== undefined ? input.email.trim() : current.email || "";
    const validationError = validateDealerInput({
      business_name: input.business_name ?? current.business_name,
      phone: input.phone ?? current.phone,
      email: mergedEmail,
      status: input.status ?? current.status,
    });
    if (validationError) {
      return { success: false, error: validationError };
    }

    const newPassword = input.password?.trim() || undefined;
    if (newPassword) {
      const passwordError = validatePassword(newPassword);
      if (passwordError) {
        return { success: false, error: passwordError };
      }
    }

    // Email must stay unique across dealers.
    const { data: emailOwner } = await admin
      .from("dealers")
      .select("id")
      .ilike("email", mergedEmail)
      .maybeSingle();
    if (emailOwner && emailOwner.id !== dealerId) {
      return { success: false, error: "هذا البريد الإلكتروني مسجل لشريك آخر" };
    }

    // And it must not belong to a staff account (shared Auth login conflict).
    const { data: staffOwner } = await admin
      .from("staff")
      .select("id")
      .ilike("email", mergedEmail)
      .maybeSingle();
    if (staffOwner) {
      return { success: false, error: "هذا البريد مستخدم لحساب موظف استخدم بريداً آخر" };
    }

    const ALLOWED_FIELDS = [
      "business_name",
      "phone",
      "email",
      "address",
      "status",
      "notes",
      "is_active",
    ] as const;
    const updateData: Record<string, unknown> = {};

    for (const field of ALLOWED_FIELDS) {
      if (input[field as keyof typeof input] !== undefined) {
        updateData[field] = input[field as keyof typeof input];
      }
    }

    // Only super_admin may move a dealer to another branch.
    if (input.branch_id !== undefined) {
      if (user.role_name !== "super_admin") {
        return { success: false, error: "تغيير فرع الوكيل متاح للمدير العام فقط" };
      }
      const newBranch = input.branch_id?.trim() || null;
      if (newBranch && !UUID_REGEX.test(newBranch)) {
        return { success: false, error: "معرف الفرع غير صحيح" };
      }
      if (newBranch) {
        const { data: branch } = await admin.from("branches").select("id").eq("id", newBranch).maybeSingle();
        if (!branch) return { success: false, error: "الفرع غير موجود" };
      }
      updateData.branch_id = newBranch;
    }

    if (Object.keys(updateData).length === 0 && !newPassword) {
      return { success: false, error: "لا توجد تغييرات" };
    }

    if (updateData.business_name !== undefined)
      updateData.business_name = (updateData.business_name as string).trim();
    if (updateData.phone !== undefined)
      updateData.phone = normalizePhone(updateData.phone as string);
    if (updateData.email !== undefined)
      updateData.email = mergedEmail;
    if (updateData.address !== undefined)
      updateData.address = (updateData.address as string)?.trim() || null;
    if (updateData.notes !== undefined)
      updateData.notes = (updateData.notes as string)?.trim() || null;

    // Keep the Auth login (email + password) in sync with the partner record.
    const emailChanged =
      mergedEmail.toLowerCase() !== (current.email || "").toLowerCase();
    let authUserId: string | null = current.user_id || null;
    let initialPassword: string | undefined;

    if (authUserId || emailChanged || newPassword) {
      const { data: usersData, error: usersError } = await admin.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });
      if (usersError) {
        return { success: false, error: "تعذّر التحقق من حسابات الدخول" };
      }

      if (authUserId) {
        const authChanges: { email?: string; password?: string; email_confirm?: boolean; user_metadata?: Record<string, unknown> } = {};
        if (emailChanged) {
          // Reject if another Auth account already owns the new email.
          const owner = usersData.users.find(
            (u) => u.id !== authUserId && u.email && u.email.toLowerCase() === mergedEmail.toLowerCase()
          );
          if (owner) {
            return { success: false, error: "هذا البريد الإلكتروني مستخدم لحساب دخول آخر" };
          }
          authChanges.email = mergedEmail;
          authChanges.email_confirm = true;
        }
        if (newPassword) {
          authChanges.password = newPassword;
          const current = usersData.users.find((u) => u.id === authUserId);
          // One-time first-login prompt: a later password reset keeps the
          // flag exactly as it was instead of forcing the change again.
          authChanges.user_metadata = {
            ...(current?.user_metadata || {}),
            must_change_password: current?.user_metadata?.must_change_password === true,
          };
        }
        if (Object.keys(authChanges).length > 0) {
          const { error: authUpdateError } = await admin.auth.admin.updateUserById(
            authUserId,
            authChanges
          );
          if (authUpdateError) {
            return { success: false, error: "تعذّر تحديث حساب دخول الشريك" };
          }
        }
      } else {
        const existingAuthUser = usersData.users.find(
          (u) => u.email && u.email.toLowerCase() === mergedEmail.toLowerCase()
        );
        const passwordToUse = newPassword || generateInitialPassword();
        if (existingAuthUser) {
          authUserId = existingAuthUser.id;
          const { error: pwError } = await admin.auth.admin.updateUserById(authUserId, {
            password: passwordToUse,
            email_confirm: true,
            user_metadata: { ...(existingAuthUser.user_metadata || {}), must_change_password: true },
          });
          if (pwError) {
            return { success: false, error: "تعذّر تعيين كلمة مرور لحساب الدخول" };
          }
          if (!newPassword) initialPassword = passwordToUse;
        } else {
          const { data: createdAuth, error: authError } =
            await admin.auth.admin.createUser({
              email: mergedEmail,
              password: passwordToUse,
              email_confirm: true,
              user_metadata: {
                business_name: updateData.business_name || current.business_name,
                role: "dealer",
                must_change_password: true,
              },
            });
          if (authError || !createdAuth.user) {
            return { success: false, error: "تعذّر إنشاء حساب دخول للشريك" };
          }
          authUserId = createdAuth.user.id;
          if (!newPassword) initialPassword = passwordToUse;
        }
        updateData.user_id = authUserId;
      }
    }

    let updateQuery = supabase
      .from("dealers")
      .update(updateData)
      .eq("id", dealerId);
    if (branchId) updateQuery = updateQuery.eq("branch_id", branchId);
    const { data, error } = await updateQuery
      .select(
        "id, user_id, business_name, phone, email, address, branch_id, status, commission_type, commission_value, notes, is_active, created_at, updated_at"
      )
      .single();

    if (error) {
      if (error.code === "23505") {
        return { success: false, error: "رقم الهاتف أو البريد مسجل مسبقاً" };
      }
      console.error("updateDealer DB error:", error.message);
      return { success: false, error: "حدث خطأ أثناء تحديث الشريك" };
    }

    await writeAuditLog(user.id, "dealer_updated", "dealers", dealerId, {
      updated_fields: Object.keys(updateData),
      password_changed: !!newPassword,
    }, "branch_id" in updateData ? (updateData.branch_id as string | null) : current.branch_id);

    return { success: true, dealer: data, initialPassword };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "UNKNOWN";
    if (msg === "UNAUTHORIZED") {
      return { success: false, error: "غير مصرح" };
    }
    if (msg === "FORBIDDEN") {
      return { success: false, error: "ليس لديك صلاحية" };
    }
    console.error("updateDealer unexpected error:", msg);
    return { success: false, error: "حدث خطأ غير متوقع" };
  }
}

export async function softDeleteDealer(
  dealerId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requireAuth();
    await requirePermission(user.id, "dealers", "delete");

    if (!isValidUUID(dealerId)) {
      return { success: false, error: "معرف الشريك غير صحيح" };
    }

    const branchId = branchScope(user);
    const supabase = await createClient();

    const dealerExists = await assertDealerExists(supabase, dealerId, branchId);
    if (!dealerExists) {
      return { success: false, error: "الشريك غير موجود" };
    }

    let updateQuery = supabase
      .from("dealers")
      .update({ is_active: false })
      .eq("id", dealerId);
    if (branchId) updateQuery = updateQuery.eq("branch_id", branchId);
    const { error } = await updateQuery;

    if (error) {
      console.error("softDeleteDealer DB error:", error.message);
      return { success: false, error: "حدث خطأ أثناء تعطيل الشريك" };
    }

    await writeAuditLog(
      user.id,
      "dealer_deactivated",
      "dealers",
      dealerId,
      {},
      branchId
    );

    return { success: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "UNKNOWN";
    if (msg === "UNAUTHORIZED") {
      return { success: false, error: "غير مصرح" };
    }
    if (msg === "FORBIDDEN") {
      return { success: false, error: "ليس لديك صلاحية" };
    }
    console.error("softDeleteDealer unexpected error:", msg);
    return { success: false, error: "حدث خطأ غير متوقع" };
  }
}

export async function activateDealer(
  dealerId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requireAuth();
    await requirePermission(user.id, "dealers", "update");

    if (!isValidUUID(dealerId)) {
      return { success: false, error: "معرف الشريك غير صحيح" };
    }

    const branchId = branchScope(user);
    const supabase = await createClient();

    const dealerExists = await assertDealerExists(supabase, dealerId, branchId);
    if (!dealerExists) {
      return { success: false, error: "الشريك غير موجود" };
    }

    let updateQuery = supabase
      .from("dealers")
      .update({ is_active: true, status: "active" })
      .eq("id", dealerId);
    if (branchId) updateQuery = updateQuery.eq("branch_id", branchId);
    const { error } = await updateQuery;

    if (error) {
      console.error("activateDealer DB error:", error.message);
      return { success: false, error: "حدث خطأ أثناء تفعيل الشريك" };
    }

    await writeAuditLog(
      user.id,
      "dealer_activated",
      "dealers",
      dealerId,
      {},
      branchId
    );

    return { success: true };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "UNKNOWN";
    if (msg === "UNAUTHORIZED") {
      return { success: false, error: "غير مصرح" };
    }
    if (msg === "FORBIDDEN") {
      return { success: false, error: "ليس لديك صلاحية" };
    }
    console.error("activateDealer unexpected error:", msg);
    return { success: false, error: "حدث خطأ غير متوقع" };
  }
}
