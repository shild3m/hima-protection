'use server'

import { z } from 'zod'
import { requireAuth, getSupabaseAdmin } from '@/lib/auth'
import { logAudit } from '@/lib/audit'
import {
  DEFAULT_MAINTENANCE_MESSAGE,
  getSiteStatus,
  invalidateSiteStatus,
} from '@/lib/site-status'
import { invalidateContactInfo, getContactInfo } from '@/lib/contact-info'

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

const ContactSchema = z.object({
  phone: z.string().trim().min(1, 'رقم الاتصال مطلوب').max(25, 'رقم الاتصال طويل (25 حرفًا كحد أقصى)'),
  whatsappCustom: z.boolean().default(false),
  whatsapp: z.string().trim().max(25, 'رقم الواتساب طويل (25 حرفًا كحد أقصى)').optional().default(''),
})

/**
 * Save the site's contact numbers.
 * When `whatsappCustom` is false the WhatsApp number is simply `phone`, so the
 * whole site has one number unless the owner opts into a second one.
 */
export async function setContactSetting(input: z.infer<typeof ContactSchema>) {
  const user = await requireAuth()
  if (!user.permissions.includes('settings:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  try {
    const validated = ContactSchema.parse(input)

    // A phone field must hold a phone: reject names/punctuation.
    const phoneDigits = validated.phone.replace(/[\s()+\-.]/g, '')
    if (!/^\d{5,15}$/.test(phoneDigits)) {
      return { success: false as const, error: 'أدخل رقمًا صحيحًا (أرقام فقط، من 5 إلى 15 رقمًا)' }
    }

    if (validated.whatsappCustom) {
      const waDigits = validated.whatsapp.replace(/[\s()+\-.]/g, '')
      if (!/^\d{5,15}$/.test(waDigits)) {
        return { success: false as const, error: 'أدخل رقم واتساب صحيح (أرقام فقط)' }
      }
    }

    if (validated.whatsappCustom && validated.whatsapp.length < 5) {
      return { success: false as const, error: 'أدخل رقم الواتساب أو ألغِ خيار «استخدام واتس برقم آخر»' }
    }

    const value = {
      phone: validated.phone,
      whatsapp_custom: validated.whatsappCustom,
      whatsapp: validated.whatsappCustom ? validated.whatsapp : '',
      updated_at: new Date().toISOString(),
    }

    const admin = getSupabaseAdmin()
    const { error } = await admin
      .from('system_settings')
      .upsert({
        key: 'contact_numbers',
        value: JSON.stringify(value),
        updated_at: new Date().toISOString(),
        updated_by: user.auth_user_id,
      })

    if (error) {
      console.error('Save contact setting error:', error)
      return { success: false as const, error: 'تعذر حفظ أرقام التواصل' }
    }

    invalidateContactInfo()

    await logAudit({
      userId: user.auth_user_id,
      action: 'contact_numbers_updated',
      resourceType: 'settings',
      resourceId: 'contact_numbers',
      newValues: { phone: value.phone, whatsapp_custom: value.whatsapp_custom },
    })

    return { success: true as const, data: value }
  } catch (err) {
    return { success: false as const, error: sanitizeError(err) }
  }
}

/**
 * Public (no auth): the contact numbers shown across the site.
 *
 * They are public anyway (header/footer links), and static pages are rendered
 * at build time — the client provider refreshes with this so the numbers a
 * visitor sees are always the saved ones, not the build-time ones.
 */
export async function getPublicContactInfo() {
  invalidateContactInfo()
  return { success: true as const, data: await getContactInfo() }
}

