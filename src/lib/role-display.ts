import { getSupabaseAdmin } from '@/lib/auth'
import { roleLabel } from '@/lib/role-labels'

/**
 * Arabic role name for a technical role name.
 *
 * Reads the stored `display_name` (migration 069) and falls back to the
 * built-in labels when the column is missing or empty, so the UI never shows
 * a raw identifier like `super_admin` in the header or sidebar.
 */
export async function getRoleDisplayName(roleName: string | null | undefined): Promise<string> {
  if (!roleName) return ''
  try {
    const { data } = await getSupabaseAdmin()
      .from('roles')
      .select('display_name')
      .eq('name', roleName)
      .maybeSingle()
    return roleLabel(roleName, data?.display_name)
  } catch {
    return roleLabel(roleName)
  }
}
