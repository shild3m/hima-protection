'use server'

import { getCurrentUser, getSupabaseAdmin } from '@/lib/auth'
import { logAudit } from '@/lib/audit'
import { sha256 } from '@/lib/crypto'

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
    if (password.length < 8) {
      return { success: false as const, error: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل' }
    }
    if (password.length > 72) {
      return { success: false as const, error: 'كلمة المرور طويلة جداً' }
    }
    if (!/^[A-Za-z0-9@$!%*?&_]+$/.test(password)) {
      return { success: false as const, error: 'كلمة المرور تقبل حروف إنجليزية وأرقاماً ورموزاً خاصة فقط (@ $ ! % * ? & _)' }
    }
    if (!/[A-Z]/.test(password)) {
      return { success: false as const, error: 'كلمة المرور يجب أن تحتوي على حرف كبير واحد على الأقل' }
    }
    if (!/[a-z]/.test(password)) {
      return { success: false as const, error: 'كلمة المرور يجب أن تحتوي على حرف صغير واحد على الأقل' }
    }
    if (!/[0-9]/.test(password)) {
      return { success: false as const, error: 'كلمة المرور يجب أن تحتوي على رقم واحد على الأقل' }
    }
    if (!/[@$!%*?&_]/.test(password)) {
      return { success: false as const, error: 'كلمة المرور يجب أن تحتوي على رمز خاص واحد على الأقل' }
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

    const { error } = await admin.auth.admin.updateUserById(staff.user_id, {
      password,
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
