import { getSupabaseAdmin } from '@/lib/auth'
import { roleLabel } from '@/lib/role-labels'

/**
 * Arabic display names for roles, stored in `system_settings` as one JSON map:
 * `{ "super_admin": "مدير النظام", ... }`.
 *
 * Kept as settings (no schema change) so the display name can be edited from
 * the roles window right away. `roles.name` stays the technical English
 * identifier that every permission check compares against.
 */
const SETTINGS_KEY = 'role_display_names'

/** Stored `{ technical name: Arabic name }` map, empty when unset. */
export async function getRoleDisplayNameMap(): Promise<Record<string, string>> {
  try {
    const { data } = await getSupabaseAdmin()
      .from('system_settings')
      .select('value')
      .eq('key', SETTINGS_KEY)
      .maybeSingle()
    if (!data?.value) return {}
    const parsed = JSON.parse(data.value) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const map: Record<string, string> = {}
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string' && value.trim()) map[key] = value.trim()
    }
    return map
  } catch {
    return {}
  }
}

/** Arabic role name for one technical role name. */
export async function getRoleDisplayName(roleName: string | null | undefined): Promise<string> {
  if (!roleName) return ''
  const map = await getRoleDisplayNameMap()
  return roleLabel(roleName, map[roleName])
}

/**
 * Stores the display name of one role, merging it into the existing map.
 * Passing `null` removes the entry (used when a role is deleted/renamed).
 */
export async function saveRoleDisplayName(
  roleName: string,
  displayName: string | null,
  updatedBy?: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = getSupabaseAdmin()
    const map = await getRoleDisplayNameMap()

    if (displayName === null) {
      delete map[roleName]
    } else {
      map[roleName] = displayName.trim()
    }

    const payload: Record<string, unknown> = {
      key: SETTINGS_KEY,
      value: JSON.stringify(map),
      updated_at: new Date().toISOString(),
    }
    if (updatedBy) payload.updated_by = updatedBy

    const { error } = await admin
      .from('system_settings')
      .upsert(payload, { onConflict: 'key' })

    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'unexpected' }
  }
}
