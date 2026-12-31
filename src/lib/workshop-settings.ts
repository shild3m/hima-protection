import { getSupabaseAdmin } from '@/lib/auth'
import { DEFAULT_LATE_GRACE_MINUTES } from '@/lib/workshop'

/**
 * Workshop settings stored in `system_settings` (key/value, no schema change).
 *
 * `workshop_late_grace_minutes`: how many minutes a customer may be late before
 * the agreed slot is released automatically. Editable from الإعدادات.
 */
const KEY = 'workshop_late_grace_minutes'

export const MIN_GRACE_MINUTES = 1
export const MAX_GRACE_MINUTES = 240

/** Configured late-arrival grace in minutes (falls back to the default). */
export async function getLateGraceMinutes(): Promise<number> {
  try {
    const { data } = await getSupabaseAdmin()
      .from('system_settings')
      .select('value')
      .eq('key', KEY)
      .maybeSingle()
    const raw = Number((data as { value?: string } | null)?.value)
    if (!Number.isFinite(raw)) return DEFAULT_LATE_GRACE_MINUTES
    return Math.max(MIN_GRACE_MINUTES, Math.min(MAX_GRACE_MINUTES, Math.round(raw)))
  } catch {
    return DEFAULT_LATE_GRACE_MINUTES
  }
}

/** Save the late-arrival grace in minutes. */
export async function setLateGraceMinutes(
  minutes: number,
  updatedBy?: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const value = Math.round(Number(minutes))
    if (!Number.isFinite(value) || value < MIN_GRACE_MINUTES || value > MAX_GRACE_MINUTES) {
      return { success: false, error: `المهلة يجب أن تكون بين ${MIN_GRACE_MINUTES} و ${MAX_GRACE_MINUTES} دقيقة` }
    }
    const payload: Record<string, unknown> = {
      key: KEY,
      value: String(value),
      updated_at: new Date().toISOString(),
    }
    if (updatedBy) payload.updated_by = updatedBy
    const { error } = await getSupabaseAdmin()
      .from('system_settings')
      .upsert(payload, { onConflict: 'key' })
    if (error) return { success: false, error: 'تعذر حفظ المهلة' }
    return { success: true }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'unexpected' }
  }
}
