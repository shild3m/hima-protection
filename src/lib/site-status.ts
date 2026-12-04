// Maintenance-mode status.
//
// Single source of truth, readable from three places:
//   - the Edge middleware (block visitors before the page renders)
//   - the public /maintenance page (show the custom message)
//   - server actions / the admin settings screen
//
// Stored in the EXISTING `system_settings` table (the `settings` table from
// migration 001 does not exist in this database):
//   key   = 'site_status'
//   value = '{"maintenance_mode":true,"maintenance_message":"...","updated_at":"..."}'
// `system_settings.value` is TEXT, hence the JSON.stringify/parse.
// The table is service-role only (RLS = super admin), so every caller below
// uses the service key — never the browser session.
//
// Uses a short module cache so the middleware does not hit the database on
// every single request. The cache is why a toggle takes up to CACHE_MS to
// reach every instance.
//
// FAIL-OPEN: if the settings read ever fails, the site stays reachable — a
// broken settings query must never lock visitors (or you) out.

import { createClient } from '@supabase/supabase-js'

export interface SiteStatus {
  maintenanceMode: boolean
  maintenanceMessage: string
}

export const DEFAULT_MAINTENANCE_MESSAGE =
  'نعمل حاليًا على تطوير الموقع والخدمات — سنعود قريبًا جدًا. شكرًا لتفهّمكم.'

const SETTING_KEY = 'site_status'
const CACHE_MS = 15_000

let cached: { value: SiteStatus; at: number } | null = null

function parseValue(raw: unknown): SiteStatus {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { maintenanceMode: false, maintenanceMessage: DEFAULT_MAINTENANCE_MESSAGE }
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const message =
      typeof parsed.maintenance_message === 'string' ? parsed.maintenance_message.trim() : ''
    return {
      maintenanceMode: parsed.maintenance_mode === true,
      maintenanceMessage: message || DEFAULT_MAINTENANCE_MESSAGE,
    }
  } catch {
    return { maintenanceMode: false, maintenanceMessage: DEFAULT_MAINTENANCE_MESSAGE }
  }
}

export async function getSiteStatus(): Promise<SiteStatus> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!url || !key) {
      return cached?.value ?? { maintenanceMode: false, maintenanceMessage: DEFAULT_MAINTENANCE_MESSAGE }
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
    // Keep the last known state if we have one, otherwise stay open.
    return cached?.value ?? { maintenanceMode: false, maintenanceMessage: DEFAULT_MAINTENANCE_MESSAGE }
  }
}

/** Called right after a write so the next read sees the new value. */
export function invalidateSiteStatus(): void {
  cached = null
}
