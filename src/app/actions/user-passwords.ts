'use server'

import { getCurrentUser, getSupabaseAdmin } from '@/lib/auth'
import { logAudit } from '@/lib/audit'
import { sha256 } from '@/lib/crypto'
import { validatePassword } from '@/lib/password-rules'

// One special code for the whole system: delete actions and super-admin password resets.
const SETTING_KEY = 'booking_delete_secret'

/** Verifies the current password against Supabase Auth without touching session cookies. */
async function verifyAuthPassword(email: string, password: string): Promise<boolean> {
  try {
    const res = await fetch(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/token?grant_type=password`,
      {
        method: 'POST',
        headers: {
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      }
    )
    return res.ok
  } catch {
    return false
  }
}

/** Self-service password change: current password + new password + confirmation. */
export async function changeOwnPassword(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string
) {
  try {
    const user = await getCurrentUser()
    if (!user || user.role_name === 'dealer') {
      return { success: false as const, error: 'غير مصرح' }
    }

    const password = newPassword.trim()
    const policyError = validatePassword(password)
    if (policyError) return { success: false as const, error: policyError }
    if (password !== confirmPassword.trim()) {
      return { success: false as const, error: 'تأكيد كلمة المرور غير مطابق' }
    }
    if (!currentPassword) {
      return { success: false as const, error: 'أدخل كلمة المرور الحالية' }
    }
    if (password === currentPassword) {
      return { success: false as const, error: 'كلمة المرور الجديدة يجب أن تختلف عن كلمة المرور الحالية' }
    }

    const validCurrent = await verifyAuthPassword(user.email, currentPassword)
    if (!validCurrent) {
      return { success: false as const, error: 'كلمة المرور الحالية غير صحيحة' }
    }

    const admin = getSupabaseAdmin()
    const { data: authUser } = await admin.auth.admin.getUserById(user.auth_user_id)
    const { error } = await admin.auth.admin.updateUserById(user.auth_user_id, {
      password,
      user_metadata: { ...(authUser?.user?.user_metadata || {}), must_change_password: false },
    })
    if (error) {
      return { success: false as const, error: 'تعذر تغيير كلمة المرور' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'change_password',
      resourceType: 'staff',
      resourceId: user.staff_id,
    })

    return { success: true as const }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

/**
 * Super admin resets any staff password using the system secret code.
 * Branch managers reset passwords of staff in their own branch (new + confirm only).
 */
export async function resetStaffPassword(
  staffId: string,
  newPassword: string,
  secretCode: string
) {
  try {
    const user = await getCurrentUser()
    if (!user || user.role_name === 'dealer' || !user.permissions.includes('staff:update')) {
      return { success: false as const, error: 'غير مصرح' }
    }

    const password = newPassword.trim()
    const policyError = validatePassword(password)
    if (policyError) {
      return { success: false as const, error: policyError }
    }

    const admin = getSupabaseAdmin()

    if (user.role_name === 'super_admin') {
      if (!secretCode.trim()) {
        return { success: false as const, error: 'أدخل الرمز الخاص' }
      }

      const { data: setting } = await admin
        .from('system_settings')
        .select('value')
        .eq('key', SETTING_KEY)
        .maybeSingle()

      if (!setting?.value) {
        return { success: false as const, error: 'لم يتم إعداد رمز تغيير كلمات المرور بعد' }
      }

      const providedHash = await sha256(secretCode.trim())
      if (providedHash !== setting.value.trim()) {
        return { success: false as const, error: 'الرمز الخاص غير صحيح' }
      }
    }

    const { data: staff } = await admin
      .from('staff')
      .select('id, email, user_id, branch_id')
      .eq('id', staffId)
      .maybeSingle()

    if (!staff) return { success: false as const, error: 'الموظف غير موجود' }
    if (user.role_name !== 'super_admin' && staff.branch_id !== user.branch_id) {
      return { success: false as const, error: 'لا يمكنك تغيير كلمة مرور موظف من فرع آخر' }
    }
    if (!staff.user_id) {
      return { success: false as const, error: 'لا يوجد حساب دخول مرتبط بهذا الموظف' }
    }

    // Preserve existing metadata. The force-change flag is one-time per user
    // (first login only): a later admin reset must neither re-trigger the
    // prompt nor cancel one that is still pending.
    const { data: authUser } = await admin.auth.admin.getUserById(staff.user_id)
    const { error } = await admin.auth.admin.updateUserById(staff.user_id, {
      password,
      user_metadata: {
        ...(authUser?.user?.user_metadata || {}),
        must_change_password: authUser?.user?.user_metadata?.must_change_password === true,
      },
    })
    if (error) {
      return { success: false as const, error: 'تعذر تغيير كلمة المرور' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'reset_password',
      resourceType: 'staff',
      resourceId: staffId,
      newValues: { email: staff.email },
    })

    return { success: true as const }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}
