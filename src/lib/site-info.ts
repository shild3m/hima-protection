// Site info (working hours, branches/locations, social links) stored in
// `system_settings` under the `site_info` key (TEXT column, JSON payload).
// Same pattern as contact-info.ts: server reads (cached) + client refresh.

import { createClient } from '@supabase/supabase-js'

export type SocialKey = 'x' | 'instagram' | 'youtube' | 'snapchat' | 'tiktok'

export interface SocialLink {
  enabled: boolean
  url: string
}

export interface Branch {
  name: string
  mapsUrl: string
}

export interface SiteInfo {
  workingHours: string
  /** One or more branches/locations. */
  branches: Branch[]
  socials: Record<SocialKey, SocialLink>
}

export const SOCIAL_KEYS: SocialKey[] = ['x', 'instagram', 'youtube', 'snapchat', 'tiktok']

export const SOCIAL_LABELS: Record<SocialKey, string> = {
  x: 'X',
  instagram: 'Instagram',
  youtube: 'YouTube',
  snapchat: 'Snapchat',
  tiktok: 'TikTok',
}

export const DEFAULT_SITE_INFO: SiteInfo = {
  workingHours: '9 صباحاً — 11 مساءً',
  branches: [{ name: 'الرياض', mapsUrl: '' }],
  socials: {
    x: { enabled: false, url: '' },
    instagram: { enabled: false, url: '' },
    youtube: { enabled: false, url: '' },
    snapchat: { enabled: false, url: '' },
    tiktok: { enabled: false, url: '' },
  },
}

const SETTING_KEY = 'site_info'
const CACHE_MS = 15_000

let cached: { value: SiteInfo; at: number } | null = null

function asString(v: unknown): string {
  return typeof v === 'string' ? v.trim() : ''
}

function normalizeUrl(url: string): string {
  const u = url.trim()
  if (!u) return ''
  if (/^https?:\/\//i.test(u)) return u
  // Allow bare domains/handles pasted without scheme.
  return `https://${u}`
}

function parseSocials(raw: unknown): Record<SocialKey, SocialLink> {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const out = {} as Record<SocialKey, SocialLink>
  for (const key of SOCIAL_KEYS) {
    const item = (src[key] && typeof src[key] === 'object' ? src[key] : {}) as Record<string, unknown>
    const url = normalizeUrl(asString(item.url))
    const enabled = item.enabled === true && url.length > 0
    out[key] = { enabled, url }
  }
  return out
}

function parseBranches(raw: unknown): Branch[] {
  if (!Array.isArray(raw)) return DEFAULT_SITE_INFO.branches
  const branches = raw
    .map((b) => {
      const obj = (b && typeof b === 'object' ? b : {}) as Record<string, unknown>
      const name = asString(obj.name).slice(0, 80)
      const mapsUrl = normalizeUrl(asString(obj.mapsUrl ?? obj.maps_url))
      return { name, mapsUrl }
    })
    .filter((b) => b.name.length > 0 || b.mapsUrl.length > 0)
    .slice(0, 10)
  return branches.length > 0 ? branches : DEFAULT_SITE_INFO.branches
}

export function parseSiteInfo(raw: unknown): SiteInfo {
  if (typeof raw !== 'string' || !raw.trim()) return DEFAULT_SITE_INFO
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const workingHours = asString(parsed.workingHours ?? parsed.working_hours).slice(0, 120) || DEFAULT_SITE_INFO.workingHours
    return {
      workingHours,
      branches: parseBranches(parsed.branches),
      socials: parseSocials(parsed.socials),
    }
  } catch {
    return DEFAULT_SITE_INFO
  }
}

export async function getSiteInfo(): Promise<SiteInfo> {
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.value

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!url || !key) return cached?.value ?? DEFAULT_SITE_INFO

    const supabase = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data, error } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', SETTING_KEY)
      .maybeSingle()

    if (error) throw error

    const value = parseSiteInfo(data?.value)
    cached = { value, at: Date.now() }
    return value
  } catch {
    return cached?.value ?? DEFAULT_SITE_INFO
  }
}

export function invalidateSiteInfo(): void {
  cached = null
}

export function enabledSocials(info: SiteInfo): Array<{ key: SocialKey; url: string; label: string }> {
  return SOCIAL_KEYS
    .map((key) => ({ key, url: info.socials[key].url, label: SOCIAL_LABELS[key], enabled: info.socials[key].enabled }))
    .filter((s) => s.enabled && s.url)
    .map(({ key, url, label }) => ({ key, url, label }))
}
