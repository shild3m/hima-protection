/**
 * Display names for the built-in roles.
 *
 * The technical names (`super_admin`, `branch_admin`, `admin`) stay unchanged
 * in the database and in every permission check — only the UI shows these
 * Arabic labels instead of the raw identifier.
 */
export const ROLE_LABELS: Record<string, string> = {
  super_admin: 'مدير النظام',
  branch_admin: 'مدير الفرع',
  admin: 'مدير',
}

/** Technical role name → display name (custom roles keep their own name). */
export function roleLabel(name: string | null | undefined): string {
  if (!name) return ''
  return ROLE_LABELS[name] || name
}

/** Built-in roles are system roles: shown by label and not renameable. */
export function isBuiltInRole(name: string | null | undefined): boolean {
  return !!name && Object.prototype.hasOwnProperty.call(ROLE_LABELS, name)
}
