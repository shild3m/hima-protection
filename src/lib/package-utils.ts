/**
 * Packages ("باقات") are regular rows in `services` marked with
 * meta_title = 'package'. This keeps the entire booking / service_materials /
 * stock reservation / invoice / commission machinery identical for both.
 * meta_description = 'popular' marks the featured package badge.
 */
export const PACKAGE_META_MARKER = 'package'
export const POPULAR_META_MARKER = 'popular'

export interface PackageLike {
  meta_title?: string | null
  meta_description?: string | null
}

export function isPackage(row: PackageLike | null | undefined): boolean {
  return row?.meta_title === PACKAGE_META_MARKER
}

export function isPopularPackage(row: PackageLike | null | undefined): boolean {
  return row?.meta_description === POPULAR_META_MARKER
}

/** Package description stores one feature per line. */
export function getPackageFeatures(description?: string | null): string[] {
  return (description || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}
