import { getSupabaseAdmin } from '@/lib/auth'
import { DEFAULT_LATE_GRACE_MINUTES, DEFAULT_WORKSHOP_CAPACITY } from '@/lib/workshop'

/**
 * Workshop settings stored in `system_settings` (key/value, no schema change).
 *
 * `workshop_late_grace_minutes`: how many minutes a customer may be late before
 * the agreed slot is released automatically. Editable from الإعدادات.
 */
const KEY = 'workshop_late_grace_minutes'

export const MIN_GRACE_MINUTES = 1
export const MAX_GRACE_MINUTES = 240

export const MIN_WORKSHOP_CAPACITY = 1
export const MAX_WORKSHOP_CAPACITY = 100

const CAPACITY_KEY = 'workshop_capacity'

/** Configured maximum number of cars served simultaneously (falls back to 5). */
export async function getWorkshopCapacity(): Promise<number> {
  try {
    const { data } = await getSupabaseAdmin()
      .from('system_settings')
      .select('value')
      .eq('key', CAPACITY_KEY)
      .maybeSingle()
    const raw = Number((data as { value?: string } | null)?.value)
    if (!Number.isFinite(raw)) return DEFAULT_WORKSHOP_CAPACITY
    return Math.max(MIN_WORKSHOP_CAPACITY, Math.min(MAX_WORKSHOP_CAPACITY, Math.round(raw)))
  } catch {
    return DEFAULT_WORKSHOP_CAPACITY
  }
}

/** Save the maximum operational capacity for servicing cars. */
export async function setWorkshopCapacity(
  capacity: number,
  updatedBy?: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const value = Math.round(Number(capacity))
    if (!Number.isFinite(value) || value < MIN_WORKSHOP_CAPACITY || value > MAX_WORKSHOP_CAPACITY) {
      return { success: false, error: `القدرة التشغيلية يجب أن تكون بين ${MIN_WORKSHOP_CAPACITY} و ${MAX_WORKSHOP_CAPACITY} سيارة` }
    }
    const payload: Record<string, unknown> = {
      key: CAPACITY_KEY,
      value: String(value),
      updated_at: new Date().toISOString(),
    }
    if (updatedBy) payload.updated_by = updatedBy
    const { error } = await getSupabaseAdmin()
      .from('system_settings')
      .upsert(payload, { onConflict: 'key' })
    if (error) return { success: false, error: 'تعذر حفظ القدرة التشغيلية' }
    return { success: true }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'unexpected' }
  }
}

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
