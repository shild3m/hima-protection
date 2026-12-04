'use server'

import { z } from 'zod'
import { requireAuth, getSupabaseAdmin } from '@/lib/auth'
import { logAudit } from '@/lib/audit'
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  getSiteStatus,
  invalidateSiteStatus,
} from '@/lib/site-status'

const SETTING_KEY = 'site_status'

const MaintenanceSchema = z.object({
  enabled: z.boolean(),
  message: z.string().max(500, 'الرسالة طويلة (500 حرف كحد أقصى)').optional(),
})

function sanitizeError(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues[0]?.message || 'بيانات غير صحيحة'
  }
  return 'حدث خطأ غير متوقع'
}

/** Current value for the settings screen (always re-read, no cache). */
export async function getMaintenanceSetting() {
  const user = await requireAuth()
  if (!user.permissions.includes('settings:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  try {
    invalidateSiteStatus()
    const status = await getSiteStatus()
    return { success: true as const, data: status }
  } catch {
    return { success: false as const, error: 'تعذر جلب إعداد الصيانة' }
  }
}

/**
 * Turn maintenance mode on/off and set the message visitors see.
 * Written with the service role: `system_settings` is locked to super admins
 * by RLS — the permission check below is the gate, the write itself bypasses
 * RLS, and the row records who changed it.
 */
export async function setMaintenanceSetting(input: z.infer<typeof MaintenanceSchema>) {
  const user = await requireAuth()
  if (!user.permissions.includes('settings:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  try {
    const validated = MaintenanceSchema.parse(input)
    const message = (validated.message ?? '').trim() || DEFAULT_MAINTENANCE_MESSAGE

    const value = {
      maintenance_mode: validated.enabled,
      maintenance_message: message,
      updated_at: new Date().toISOString(),
    }

    const admin = getSupabaseAdmin()
    const { error } = await admin
      .from('system_settings')
      .upsert({
        key: SETTING_KEY,
        // `system_settings.value` is TEXT, so the payload travels as JSON.
        value: JSON.stringify(value),
        updated_at: new Date().toISOString(),
        updated_by: user.auth_user_id,
      })

    if (error) {
      console.error('Save maintenance setting error:', error)
      return { success: false as const, error: 'تعذر حفظ إعداد الصيانة' }
    }

    invalidateSiteStatus()

    await logAudit({
      userId: user.auth_user_id,
      action: validated.enabled ? 'maintenance_mode_enabled' : 'maintenance_mode_disabled',
      resourceType: 'settings',
      resourceId: SETTING_KEY,
      newValues: { maintenance_mode: validated.enabled, maintenance_message: message },
    })

    return { success: true as const, data: value }
  } catch (err) {
    return { success: false as const, error: sanitizeError(err) }
  }
}
