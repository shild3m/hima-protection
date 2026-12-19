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
import {
  DEFAULT_SITE_INFO,
  SOCIAL_KEYS,
  SOCIAL_LABELS,
  getSiteInfo,
  invalidateSiteInfo,
  type SiteInfo,
  type SocialKey,
} from '@/lib/site-info'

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


const SocialLinkSchema = z.object({
  enabled: z.boolean().default(false),
  url: z.string().trim().max(300, 'الرابط طويل جدًا').optional().default(''),
})

const BranchSchema = z.object({
  name: z.string().trim().min(1, 'اسم الفرع مطلوب').max(80, 'اسم الفرع طويل'),
  mapsUrl: z.string().trim().max(500, 'رابط الخريطة طويل').optional().default(''),
})

const SiteInfoSchema = z.object({
  workingHours: z.string().trim().min(1, 'ساعات العمل مطلوبة').max(120, 'ساعات العمل طويلة'),
  branches: z.array(BranchSchema).min(1, 'أضف فرعًا واحدًا على الأقل').max(10, 'الحد الأقصى 10 فروع'),
  socials: z.object({
    x: SocialLinkSchema,
    instagram: SocialLinkSchema,
    youtube: SocialLinkSchema,
    snapchat: SocialLinkSchema,
    tiktok: SocialLinkSchema,
  }),
})

function normalizeHttpUrl(raw: string): string {
  const u = raw.trim()
  if (!u) return ''
  if (/^https?:\/\//i.test(u)) return u
  return `https://${u}`
}

function isValidHttpUrl(url: string): boolean {
  try {
    const p = new URL(url)
    return p.protocol === 'http:' || p.protocol === 'https:'
  } catch {
    return false
  }
}

export async function getSiteInfoSetting() {
  const user = await requireAuth()
  if (!user.permissions.includes('settings:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }
  try {
    invalidateSiteInfo()
    const info = await getSiteInfo()
    return { success: true as const, data: info }
  } catch {
    return { success: false as const, error: 'تعذر جلب معلومات الموقع' }
  }
}

export async function setSiteInfoSetting(input: z.infer<typeof SiteInfoSchema>) {
  const user = await requireAuth()
  if (!user.permissions.includes('settings:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  try {
    const validated = SiteInfoSchema.parse(input)

    const branches = validated.branches.map((b) => {
      const mapsUrl = normalizeHttpUrl(b.mapsUrl || '')
      if (mapsUrl && !isValidHttpUrl(mapsUrl)) {
        throw new z.ZodError([{ code: 'custom', path: ['branches'], message: 'رابط Google Maps غير صحيح' } as any])
      }
      return { name: b.name.trim(), mapsUrl }
    })

    const socials = {} as SiteInfo['socials']
    for (const key of SOCIAL_KEYS as SocialKey[]) {
      const item = validated.socials[key]
      const url = normalizeHttpUrl(item.url || '')
      if (url && !isValidHttpUrl(url)) {
        throw new z.ZodError([{ code: 'custom', path: ['socials', key], message: `رابط ${SOCIAL_LABELS[key]} غير صحيح` } as any])
      }
      if (item.enabled && !url) {
        throw new z.ZodError([{ code: 'custom', path: ['socials', key], message: `أدخل رابط ${SOCIAL_LABELS[key]} أو أوقف التفعيل` } as any])
      }
      socials[key] = { enabled: item.enabled && !!url, url }
    }

    const value: SiteInfo = {
      workingHours: validated.workingHours.trim(),
      branches,
      socials,
    }

    const admin = getSupabaseAdmin()
    const { error } = await admin
      .from('system_settings')
      .upsert({
        key: 'site_info',
        value: JSON.stringify({ ...value, updated_at: new Date().toISOString() }),
        updated_at: new Date().toISOString(),
        updated_by: user.auth_user_id,
      })

    if (error) {
      console.error('Save site info setting error:', error)
      return { success: false as const, error: 'تعذر حفظ معلومات الموقع' }
    }

    invalidateSiteInfo()

    await logAudit({
      userId: user.auth_user_id,
      action: 'site_info_updated',
      resourceType: 'settings',
      resourceId: 'site_info',
      newValues: {
        workingHours: value.workingHours,
        branchesCount: value.branches.length,
        enabledSocials: SOCIAL_KEYS.filter((k) => value.socials[k as SocialKey].enabled),
      },
    })

    return { success: true as const, data: value }
  } catch (err) {
    return { success: false as const, error: sanitizeError(err) }
  }
}

/** Public (no auth): site info for contact/footer. */
export async function getPublicSiteInfo() {
  invalidateSiteInfo()
  return { success: true as const, data: await getSiteInfo() }
}
