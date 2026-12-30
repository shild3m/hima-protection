/**
 * Display names for roles.
 *
 * Every role carries a technical English `name` (used by every permission
 * check in the code) and an Arabic `display_name` stored in the database —
 * that is what the UI shows. `ROLE_LABELS` stays as the fallback for the three
 * built-in roles, so a row created before the display name existed still shows
 * a readable name.
 */
export const ROLE_LABELS: Record<string, string> = {
  super_admin: 'مدير النظام',
  branch_admin: 'مدير الفرع',
  admin: 'مدير',
}

/**
 * Name to show for a role: the stored display name first, then the built-in
 * label, then the technical name as the last resort.
 */
export function roleLabel(
  name: string | null | undefined,
  displayName?: string | null,
): string {
  const shown = (displayName || '').trim()
  if (shown) return shown
  if (!name) return ''
  return ROLE_LABELS[name] || name
}

/** Built-in roles are system roles: their technical name cannot be changed. */
export function isBuiltInRole(name: string | null | undefined): boolean {
  return !!name && Object.prototype.hasOwnProperty.call(ROLE_LABELS, name)
}
