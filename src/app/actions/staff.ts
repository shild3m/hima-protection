'use server'

import { requireAuth, requirePermission, getSupabaseAdmin, invalidateUserCache } from '@/lib/auth'
import { branchScope } from '@/lib/branch'
import { checkRateLimit } from '@/lib/rate-limit'
import { logAudit } from '@/lib/audit'
import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import { validatePassword } from '@/lib/password-rules'

function generateInitialPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghijkmnopqrstuvwxyz'
  const digits = '23456789'
  const special = '@$!%*?&_'
  const all = upper + lower + digits + special
  const pick = (chars: string) => chars[randomBytes(1)[0] % chars.length]
  const chars = [
    pick(upper),
    pick(lower),
    pick(digits),
    pick(special),
    ...Array.from({ length: 8 }, () => pick(all)),
  ]
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomBytes(1)[0] % (i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

const StaffCreateSchema = z.object({
  email: z.string().regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'البريد الإلكتروني غير صحيح'),
  full_name: z.string().min(2, 'الاسم يجب أن يكون حرفين على الأقل').max(200),
  phone: z.string().max(20).optional(),
  role_id: z.string().uuid('معرف الدور غير صحيح').optional(),
  branch_id: z.string().uuid('معرف الفرع غير صحيح').optional().nullable(),
  password: z.string().max(72).optional(),
})

const StaffUpdateSchema = z.object({
  full_name: z.string().min(2).max(200).optional(),
  email: z.string().regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'البريد الإلكتروني غير صحيح').optional(),
  phone: z.string().max(20).optional(),
  role_id: z.string().uuid().optional(),
  is_active: z.boolean().optional(),
  branch_id: z.string().uuid().optional().nullable(),
})

export async function getStaff(search?: string, page = 1, pageSize = 20) {
  try {
    const user = await requirePermission('staff', 'read')
    const branchId = branchScope(user)
    const admin = getSupabaseAdmin()
    let query = admin
      .from('staff')
      .select('id, email, full_name, phone, role, role_id, branch_id, is_active, created_at, updated_at', { count: 'exact' })

    if (branchId) query = query.eq('branch_id', branchId)

    if (search) {
      const sanitized = search.replace(/[%_]/g, '')
      query = query.or(`full_name.ilike.%${sanitized}%,email.ilike.%${sanitized}%,phone.ilike.%${sanitized}%`)
    }

    const from = (page - 1) * pageSize
    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, from + pageSize - 1)

    if (error) return { success: false, error: 'تعذر جلب بيانات الموظفين' }
    return {
      success: true,
      data: data || [],
      pagination: { page, pageSize, total: count || 0, totalPages: Math.ceil((count || 0) / pageSize) },
    }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

export async function createStaff(input: {
  email: string
  full_name: string
  phone?: string
  role_id?: string
  branch_id?: string | null
  password?: string
}) {
  try {
    const user = await requirePermission('staff', 'create')
    const rl = await checkRateLimit('staff:create')
    if (!rl.ok) return { success: false, error: rl.error }

    const parsed = StaffCreateSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0].message }
    }

    const data = parsed.data
    const admin = getSupabaseAdmin()

    const chosenPassword = data.password?.trim() || ''
    if (chosenPassword) {
      const passwordError = validatePassword(chosenPassword)
      if (passwordError) return { success: false, error: passwordError }
    }

    // Non-super-admin callers (e.g. branch_admin) always create an "admin"
    // staff member in their own branch; role and branch are fixed server-side.
    let resolvedRoleId = data.role_id
    if (user.role_name !== 'super_admin') {
      const { data: fixedRole, error: fixedRoleError } = await admin
        .from('roles')
        .select('id')
        .eq('name', 'admin')
        .maybeSingle()
      if (fixedRoleError || !fixedRole) {
        return { success: false, error: 'الدور المحدد غير موجود' }
      }
      resolvedRoleId = fixedRole.id
    } else if (!resolvedRoleId) {
      return { success: false, error: 'يرجى اختيار الدور' }
    }

    // Resolve role_id to actual role name from database (do NOT trust client-provided role string)
    const { data: roleRecord } = await admin
      .from('roles')
      .select('id, name')
      .eq('id', resolvedRoleId)
      .single()

    if (!roleRecord) {
      return { success: false, error: 'الدور المحدد غير موجود' }
    }

    const actualRoleName = roleRecord.name

    const { data: existingStaff } = await admin
      .from('staff')
      .select('id')
      .ilike('email', data.email)
      .maybeSingle()
    if (existingStaff) {
      return { success: false, error: 'هذا البريد مسجل لموظف آخر' }
    }

    // The same email must not be used for a partner (dealer) login either:
    // both share one Auth account, which would break roles and passwords.
    const { data: existingDealer } = await admin
      .from('dealers')
      .select('id')
      .ilike('email', data.email)
      .maybeSingle()
    if (existingDealer) {
      return { success: false, error: 'هذا البريد مستخدم لحساب شريك استخدم بريداً آخر' }
    }

    // Nobody can create another super_admin from the UI, not even super_admin.
    if (actualRoleName === 'super_admin') {
      return { success: false, error: 'لا يمكن إنشاء مدير عام' }
    }

    // Link an existing auth account or create one so password reset works.
    const { data: usersData, error: usersError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
    if (usersError) {
      return { success: false, error: 'تعذر التحقق من حسابات الدخول' }
    }
    const existingAuthUser = usersData.users.find(
      (u) => u.email && u.email.toLowerCase() === data.email.toLowerCase()
    )

    let authUserId: string
    let initialPassword: string | null = null

    if (existingAuthUser) {
      authUserId = existingAuthUser.id
      const passwordToUse = chosenPassword || generateInitialPassword()
      const { error: updateAuthError } = await admin.auth.admin.updateUserById(authUserId, {
        password: passwordToUse,
        email_confirm: true,
        user_metadata: { ...(existingAuthUser.user_metadata || {}), must_change_password: true },
      })
      if (updateAuthError) {
        return { success: false, error: 'تعذر تحديث كلمة مرور حساب تسجيل الدخول' }
      }
      initialPassword = passwordToUse
    } else {
      const passwordToUse = chosenPassword || generateInitialPassword()
      const { data: createdAuth, error: authError } = await admin.auth.admin.createUser({
        email: data.email,
        password: passwordToUse,
        email_confirm: true,
        user_metadata: { full_name: data.full_name, must_change_password: true },
      })
      if (authError || !createdAuth.user) {
        return { success: false, error: 'تعذر إنشاء حساب الدخول للموظف' }
      }
      authUserId = createdAuth.user.id
      initialPassword = passwordToUse
    }

    const { data: result, error } = await admin
      .from('staff')
      .insert({
        email: data.email,
        full_name: data.full_name,
        phone: data.phone || null,
        role_id: resolvedRoleId,
        role: actualRoleName,
        branch_id: user.role_name === 'super_admin' ? (data.branch_id || null) : user.branch_id,
        user_id: authUserId,
        is_active: true,
      })
      .select()
      .single()
    if (error) return { success: false, error: 'تعذر إنشاء الموظف' }
    await logAudit({ userId: user.auth_user_id, action: 'create', resourceType: 'staff', resourceId: result.id, newValues: { email: data.email, full_name: data.full_name, role: actualRoleName }, branchId: result.branch_id ?? null })
    return { success: true, data: result, initialPassword }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

export async function updateStaff(id: string, input: {
  full_name?: string
  email?: string
  phone?: string
  role_id?: string
  is_active?: boolean
  branch_id?: string | null
}) {
  try {
    const user = await requirePermission('staff', 'update')
    const branchId = branchScope(user)
    const rl = await checkRateLimit('staff:update')
    if (!rl.ok) return { success: false, error: rl.error }

    const parsed = StaffUpdateSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false, error: parsed.error.issues[0].message }
    }

    const data = parsed.data
    const admin = getSupabaseAdmin()

    const { data: target } = await admin
      .from('staff')
      .select('id, email, role, user_id, is_active, branch_id')
      .eq('id', id)
      .single()
    if (!target) return { success: false, error: 'الموظف غير موجود' }

    if (branchId) {
      if (target.branch_id !== branchId) {
        return { success: false, error: 'لا يمكنك تعديل موظف من فرع آخر' }
      }
      if (data.branch_id !== undefined) {
        return { success: false, error: 'لا يمكنك تغيير فرع الموظف' }
      }
    }

    // Exactly one super_admin: it can never be demoted or deactivated.
    if (target.role === 'super_admin') {
      if (data.role_id !== undefined) {
        return { success: false, error: 'لا يمكن تغيير دور مدير عام' }
      }
      if (data.is_active === false) {
        return { success: false, error: 'لا يمكن تعطيل مدير عام' }
      }
    }

    // Self-modification guard: prevent staff from modifying their own role or active status
    if (id === user.staff_id) {
      if (data.role_id !== undefined) {
        return { success: false, error: 'لا يمكنك تغيير دورك الخاص' }
      }
      if (data.is_active !== undefined) {
        return { success: false, error: 'لا يمكنك تعطيل حسابك الخاص' }
      }
    }

    // Email change: super_admin may change any e-mail; a branch manager may
    // change e-mails of his branch's staff but never his own account (its
    // creator is the super admin - approved rule).
    let newEmail: string | null = null
    if (data.email !== undefined) {
      const email = data.email.trim().toLowerCase()
      if (id === user.staff_id && user.role_name !== 'super_admin') {
        return { success: false, error: 'لا يمكنك تغيير بريد حسابك الخاص' }
      }
      if (email !== (target.email || '').toLowerCase()) {
        const { data: emailTaken } = await admin
          .from('staff')
          .select('id')
          .ilike('email', email)
          .neq('id', id)
          .maybeSingle()
        if (emailTaken) {
          return { success: false, error: 'هذا البريد مسجل لموظف آخر' }
        }

        const { data: dealerTaken } = await admin
          .from('dealers')
          .select('id')
          .ilike('email', email)
          .maybeSingle()
        if (dealerTaken) {
          return { success: false, error: 'هذا البريد مستخدم لحساب شريك استخدم بريداً آخر' }
        }

        const { data: usersData, error: usersError } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 })
        if (usersError) {
          return { success: false, error: 'تعذّر التحقق من حسابات الدخول' }
        }
        const owner = usersData.users.find(
          u => u.id !== target.user_id && u.email && u.email.toLowerCase() === email
        )
        if (owner) {
          return { success: false, error: 'هذا البريد مستخدم بحساب دخول آخر' }
        }

        newEmail = email
      }
    }

    // Resolve role_id to actual role name from database if provided
    let actualRoleName: string | null = null
    if (data.role_id) {
      const { data: roleRecord } = await admin
        .from('roles')
        .select('id, name')
        .eq('id', data.role_id)
        .single()

      if (!roleRecord) {
        return { success: false, error: 'الدور المحدد غير موجود' }
      }
      actualRoleName = roleRecord.name

      // Nobody can assign the super_admin role from the UI.
      if (actualRoleName === 'super_admin') {
        return { success: false, error: 'لا يمكن تعيين دور مدير عام' }
      }
    }

    // Build explicit allowlist - no spread
    const updateData: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    }
    if (data.full_name !== undefined) updateData.full_name = data.full_name
    if (newEmail) updateData.email = newEmail
    if (data.phone !== undefined) updateData.phone = data.phone
    if (data.role_id !== undefined) {
      updateData.role_id = data.role_id
      updateData.role = actualRoleName
    }
    if (data.is_active !== undefined) updateData.is_active = data.is_active
    if (user.role_name === 'super_admin' && data.branch_id !== undefined) {
      updateData.branch_id = data.branch_id
    }

    // The login e-mail lives in Supabase Auth: sync it first so a failure
    // there leaves the staff row untouched.
    if (newEmail && target.user_id) {
      const { error: authError } = await admin.auth.admin.updateUserById(target.user_id, {
        email: newEmail,
        email_confirm: true,
      })
      if (authError) {
        return { success: false, error: 'تعذر تحديث بريد حساب الدخول' }
      }
    }

    let updateQuery = admin
      .from('staff')
      .update(updateData)
      .eq('id', id)
    if (branchId) {
      updateQuery = updateQuery.eq('branch_id', branchId)
    }
    const { data: result, error } = await updateQuery.select().single()
    if (error) return { success: false, error: 'تعذر تحديث بيانات الموظف' }
    // Invalidate permission cache when role, active status or branch changed
    if (data.role_id !== undefined || data.is_active !== undefined || data.branch_id !== undefined) {
      const user_id = result?.user_id
      if (user_id) invalidateUserCache(user_id)
    }
    await logAudit({
      userId: user.auth_user_id,
      action: 'update',
      resourceType: 'staff',
      resourceId: id,
      newValues: updateData,
      oldValues: newEmail ? { email: target.email } : undefined,
      branchId: data.branch_id !== undefined ? data.branch_id : target.branch_id,
    })
    return { success: true, data: result }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

export async function toggleStaffStatus(id: string) {
  try {
    const user = await requirePermission('staff', 'update')
    const branchId = branchScope(user)
    const rl = await checkRateLimit('staff:update')
    if (!rl.ok) return { success: false, error: rl.error }

    const admin = getSupabaseAdmin()

    // Self-modification guard
    if (id === user.staff_id) {
      return { success: false, error: 'لا يمكنك تعطيل حسابك الخاص' }
    }

    const { data: current } = await admin.from('staff').select('is_active, role, branch_id').eq('id', id).single()
    if (!current) return { success: false, error: 'الموظف غير موجود' }
    if (branchId && current.branch_id !== branchId) {
      return { success: false, error: 'لا يمكنك تعديل موظف من فرع آخر' }
    }
    if (current.role === 'super_admin') {
      return { success: false, error: 'لا يمكن تعطيل مدير عام' }
    }
    let toggleQuery = admin
      .from('staff')
      .update({ is_active: !current.is_active, updated_at: new Date().toISOString() })
      .eq('id', id)
    if (branchId) {
      toggleQuery = toggleQuery.eq('branch_id', branchId)
    }
    const { data, error } = await toggleQuery.select().single()
    if (error) return { success: false, error: 'تعذر تحديث حالة الموظف' }
    // Invalidate affected user's permission cache so toggles take effect immediately
    const user_id = data?.user_id
    if (user_id) invalidateUserCache(user_id)
    await logAudit({ userId: user.auth_user_id, action: 'toggle_status', resourceType: 'staff', resourceId: id, newValues: { is_active: !current.is_active }, branchId: current.branch_id })
    return { success: true, data }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

export async function deleteStaff(id: string) {
  try {
    const user = await requirePermission('staff', 'delete')
    const branchId = branchScope(user)

    if (id === user.staff_id) {
      return { success: false, error: 'لا يمكنك حذف حسابك الخاص' }
    }

    const admin = getSupabaseAdmin()
    const { data: target } = await admin
      .from('staff')
      .select('id, email, role, user_id, branch_id')
      .eq('id', id)
      .single()

    if (!target) return { success: false, error: 'الموظف غير موجود' }
    if (branchId && target.branch_id !== branchId) {
      return { success: false, error: 'لا يمكنك حذف موظف من فرع آخر' }
    }
    if (target.role === 'super_admin') {
      return { success: false, error: 'لا يمكن حذف مدير عام' }
    }

    let deleteQuery = admin.from('staff').delete().eq('id', id)
    if (branchId) {
      deleteQuery = deleteQuery.eq('branch_id', branchId)
    }
    const { error } = await deleteQuery

    if (error) return { success: false, error: 'تعذر حذف الموظف' }

    if (target.user_id) invalidateUserCache(target.user_id)

    await logAudit({
      userId: user.auth_user_id,
      action: 'delete',
      resourceType: 'staff',
      resourceId: id,
      oldValues: { email: target.email, role: target.role },
      branchId: target.branch_id,
    })

    return { success: true }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}
