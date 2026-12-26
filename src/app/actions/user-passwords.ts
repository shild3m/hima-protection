'use server'

import { getCurrentUser, getSupabaseAdmin } from '@/lib/auth'
import { logAudit } from '@/lib/audit'
import { sha256 } from '@/lib/crypto'
import { validatePassword } from '@/lib/password-rules'

// One special code for the whole system: delete actions and password resets.
const SETTING_KEY = 'booking_delete_secret'

export async function resetStaffPassword(
  staffId: string,
  newPassword: string,
  secretCode: string
) {
  try {
    const user = await getCurrentUser()
    if (!user || user.role_name !== 'super_admin') {
      return { success: false as const, error: 'غير مصرح — المدير العام فقط' }
    }

    const password = newPassword.trim()
    const policyError = validatePassword(password)
    if (policyError) {
      return { success: false as const, error: policyError }
    }
    if (!secretCode.trim()) {
      return { success: false as const, error: 'أدخل الرمز الخاص' }
    }

    const admin = getSupabaseAdmin()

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

    const { data: staff } = await admin
      .from('staff')
      .select('id, email, user_id')
      .eq('id', staffId)
      .maybeSingle()

    if (!staff) return { success: false as const, error: 'الموظف غير موجود' }
    if (!staff.user_id) {
      return { success: false as const, error: 'لا يوجد حساب دخول مرتبط بهذا الموظف' }
    }

    // Preserve existing metadata and only add the force-change flag.
    const { data: authUser } = await admin.auth.admin.getUserById(staff.user_id)
    const { error } = await admin.auth.admin.updateUserById(staff.user_id, {
      password,
      user_metadata: { ...(authUser?.user?.user_metadata || {}), must_change_password: true },
    })
    if (error) {
      return { success: false as const, error: 'تعذر تغيير كلمة المرور' }
    }

    await logAudit({
      userId: user.staff_id,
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
