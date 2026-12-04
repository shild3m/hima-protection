// Contact numbers (personal phone + WhatsApp), stored in `system_settings`
// under the `contact_numbers` key (TEXT column, so the payload is JSON).
//
// The root layout reads them once per request (short module cache) and hands
// them to `ContactProvider`, which feeds every client component through the
// `useContact()` hook. Server components (Footer, services, maintenance) read
// them directly with `getContactInfo()`.
//
// Defaults keep the site exactly as it is today until someone fills them in.

import { createClient } from '@supabase/supabase-js'

export interface ContactInfo {
  /** Personal/phone number as typed, e.g. `+966500000000` (used by tel: links). */
  phone: string
  /** WhatsApp number (digits only) — equals `phone` unless a separate one is set. */
  whatsapp: string
  /** Whether the owner opted into a different WhatsApp number. */
  whatsappCustom: boolean
}

export const DEFAULT_PHONE = '+966500000000'
const DEFAULT_PHONE_DIGITS = '966500000000'

const SETTING_KEY = 'contact_numbers'
const CACHE_MS = 15_000

let cached: { value: ContactInfo; at: number } | null = null

/** Digits only, and a local `05…` number becomes `9665…` for wa.me. */
export function toWaDigits(value: string): string {
  const digits = (value || '').replace(/[^\d]/g, '')
  if (digits.startsWith('0')) return `966${digits.slice(1)}`
  return digits
}

/** `tel:` href — keeps whatever the owner typed (it may contain spaces). */
export function toTelHref(value: string): string {
  return `tel:${(value || '').replace(/[^\d+]/g, '')}`
}

export function toWaHref(value: string): string {
  const digits = toWaDigits(value) || DEFAULT_PHONE_DIGITS
  return `https://wa.me/${digits}`
}

function parseValue(raw: unknown): ContactInfo {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { phone: DEFAULT_PHONE, whatsapp: DEFAULT_PHONE_DIGITS, whatsappCustom: false }
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const phone = typeof parsed.phone === 'string' && parsed.phone.trim()
      ? parsed.phone.trim()
      : DEFAULT_PHONE
    const whatsappCustom = parsed.whatsapp_custom === true
    const whatsappInput = typeof parsed.whatsapp === 'string' ? parsed.whatsapp.trim() : ''
    return {
      phone,
      whatsapp: toWaDigits(whatsappCustom && whatsappInput ? whatsappInput : phone),
      whatsappCustom,
    }
  } catch {
    return { phone: DEFAULT_PHONE, whatsapp: DEFAULT_PHONE_DIGITS, whatsappCustom: false }
  }
}

export async function getContactInfo(): Promise<ContactInfo> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!url || !key) {
      return cached?.value ?? { phone: DEFAULT_PHONE, whatsapp: DEFAULT_PHONE_DIGITS, whatsappCustom: false }
    }

    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', SETTING_KEY)
      .maybeSingle()

    if (error) throw error

    const value = parseValue(data?.value)
    cached = { value, at: Date.now() }
    return value
  } catch {
    return cached?.value ?? { phone: DEFAULT_PHONE, whatsapp: DEFAULT_PHONE_DIGITS, whatsappCustom: false }
  }
}

export function invalidateContactInfo(): void {
  cached = null
}
