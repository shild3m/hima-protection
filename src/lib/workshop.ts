/**
 * Workshop concurrency rules.
 *
 * The branch can work on WORKSHOP_CAPACITY cars at the same time. A booking
 * occupies a place while it is physically in the workshop (`in_progress`),
 * and a planned appointment occupies the interval
 * [appointment start → estimated finish] so the system can tell in advance
 * whether a slot has room.
 *
 * Pure functions — shared by the server actions and the admin UI.
 */

/** Maximum cars the branch can work on simultaneously (default when not configured). */
export const DEFAULT_WORKSHOP_CAPACITY = 5

/** Kept for backwards compatibility with older imports. */
export const WORKSHOP_CAPACITY = DEFAULT_WORKSHOP_CAPACITY

/** Default late-arrival grace (minutes) when the setting is not configured. */
export const DEFAULT_LATE_GRACE_MINUTES = 20

/** Kept for backwards compatibility with older imports. */
export const LATE_GRACE_MINUTES = DEFAULT_LATE_GRACE_MINUTES

/** Working slots shown in the appointment picker (every 30 minutes). */
export const SLOT_TIMES: string[] = (() => {
  const slots: string[] = []
  for (let hour = 9; hour <= 18; hour++) {
    slots.push(`${String(hour).padStart(2, '0')}:00`)
    if (hour < 18) slots.push(`${String(hour).padStart(2, '0')}:30`)
  }
  return slots
})()

export interface OccupiedInterval {
  start: number
  end: number
  bookingId?: string
  status: string
}

export interface WorkshopBookingLike {
  id: string
  status: string
  preferred_date: string | null
  preferred_time: string | null
  created_at: string
  admin_notes?: string | null
  duration_minutes?: number | null
}

const DEFAULT_DURATION_MINUTES = 60

/** Marker stored inside admin_notes, e.g. `[موعد المركز: 2026-01-02 10:15 | الانتهاء: 2026-01-02 12:15]`. */
const MARKER_REGEX = /\[موعد (?:الورشة|المركز):\s*(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})\s*\|\s*الانتهاء:\s*(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})\s*\]/

export function parseWorkshopMarker(adminNotes: string | null | undefined): { start: Date; end: Date } | null {
  if (!adminNotes) return null
  const match = adminNotes.match(MARKER_REGEX)
  if (!match) return null
  const start = new Date(`${match[1]}T${match[2]}:00`)
  const end = new Date(`${match[3]}T${match[4]}:00`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null
  return { start, end }
}

export function buildWorkshopMarker(start: Date, end: Date): string {
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return `[موعد المركز: ${fmt(start)} | الانتهاء: ${fmt(end)}]`
}

/** Replace (or append) the marker line inside admin notes. */
export function upsertWorkshopMarker(adminNotes: string | null | undefined, start: Date, end: Date): string {
  const marker = buildWorkshopMarker(start, end)
  const current = adminNotes || ''
  if (MARKER_REGEX.test(current)) return current.replace(MARKER_REGEX, marker)
  return current.trim() ? `${current.trim()}\n${marker}` : marker
}

export function removeWorkshopMarker(adminNotes: string | null | undefined): string {
  return (adminNotes || '').replace(MARKER_REGEX, '').replace(/\n{2,}/g, '\n').trim()
}

/** Appointment start as a Date, from preferred_date + preferred_time (fallback: created_at). */
export function appointmentStart(booking: Pick<WorkshopBookingLike, 'preferred_date' | 'preferred_time' | 'created_at' | 'admin_notes'>): Date {
  const marker = parseWorkshopMarker(booking.admin_notes)
  if (marker) return marker.start
  if (booking.preferred_date) {
    const time = (booking.preferred_time || '09:00').slice(0, 5)
    const d = new Date(`${booking.preferred_date}T${time}:00`)
    if (!Number.isNaN(d.getTime())) return d
  }
  return new Date(booking.created_at)
}

/** Estimated finish: explicit marker → otherwise start + service duration. */
export function estimatedFinish(
  booking: WorkshopBookingLike,
  fallbackMinutes = DEFAULT_DURATION_MINUTES,
): Date {
  const marker = parseWorkshopMarker(booking.admin_notes)
  if (marker) return marker.end
  const start = appointmentStart(booking)
  const minutes = booking.duration_minutes && booking.duration_minutes > 0 ? booking.duration_minutes : fallbackMinutes
  return new Date(start.getTime() + minutes * 60000)
}

/**
 * The interval a booking occupies in the workshop.
 *
 * - `in_progress` always occupies right now — the status itself is the source
 *   of truth, so an overdue estimate never frees its place.
 * - `contacted` occupies its planned window [appointment → estimated finish],
 *   but releases automatically once the customer is later than
 *   LATE_GRACE_MINUTES and has not arrived (no-show).
 * - `new` with a planned date occupies its window the same way.
 */
export function occupancyInterval(
  booking: WorkshopBookingLike,
  now = Date.now(),
  graceMinutes = DEFAULT_LATE_GRACE_MINUTES,
): OccupiedInterval {
  // Completed and cancelled bookings never occupy a place, even if they still
  // keep their appointment as a historical record.
  if (booking.status === 'completed' || booking.status === 'cancelled') {
    return { start: now, end: now, bookingId: booking.id, status: booking.status }
  }
  const start = appointmentStart(booking).getTime()
  const end = estimatedFinish(booking).getTime()
  const minutes = booking.duration_minutes && booking.duration_minutes > 0 ? booking.duration_minutes : 60
  if (booking.status === 'in_progress') {
    // A car in service always occupies its place. If it already passed its
    // estimated finish, assume it still needs at least one service duration
    // from now, so it never silently disappears from the count.
    const effectiveEnd = Math.max(end, now + minutes * 60000)
    return { start: Math.min(start, now), end: effectiveEnd, bookingId: booking.id, status: booking.status }
  }
  const graceEnd = start + graceMinutes * 60000
  if ((booking.status === 'contacted' || booking.status === 'new') && now > graceEnd) {
    // The customer is late beyond the grace window → the place is free again.
    return { start: now, end: now, bookingId: booking.id, status: 'released' }
  }
  return { start, end, bookingId: booking.id, status: booking.status }
}

/** True when a contacted/new booking is past its start + grace and never arrived. */
export function isNoShow(
  booking: WorkshopBookingLike,
  now = Date.now(),
  graceMinutes = DEFAULT_LATE_GRACE_MINUTES,
): boolean {
  if (booking.status !== 'contacted' && booking.status !== 'new') return false
  const start = appointmentStart(booking).getTime()
  if (Number.isNaN(start)) return false
  return now > start + graceMinutes * 60000
}

/** How many minutes late the customer is (0 when on time / not started). */
export function minutesLate(booking: WorkshopBookingLike, now = Date.now()): number {
  const start = appointmentStart(booking).getTime()
  if (Number.isNaN(start) || now <= start) return 0
  return Math.floor((now - start) / 60000)
}

/**
 * Peak number of cars (existing + one extra) during [start, end).
 * Samples every 5 minutes plus both edges, so partial overlaps are caught.
 */
export function peakConcurrent(
  existing: OccupiedInterval[],
  start: number,
  end: number,
  extra = 1,
): number {
  if (end <= start) end = start + 60000
  const points: number[] = [start, end - 1]
  for (let t = start + 5 * 60000; t < end; t += 5 * 60000) points.push(t)
  let peak = extra
  for (const t of points) {
    let count = extra
    for (const item of existing) {
      if (item.start <= t && t < item.end) count++
    }
    if (count > peak) peak = count
  }
  return peak
}

/** Peak concurrent cars during [start, end) plus the moment it happens. */
export function peakConcurrentDetail(
  existing: OccupiedInterval[],
  start: number,
  end: number,
  extra = 1,
): { count: number; at: number } {
  if (end <= start) end = start + 60000
  const points: number[] = [start, end - 1]
  for (let t = start + 5 * 60000; t < end; t += 5 * 60000) points.push(t)
  let best = { count: extra, at: start }
  for (const t of points) {
    let count = extra
    for (const item of existing) {
      if (item.start <= t && t < item.end) count++
    }
    if (count > best.count) best = { count, at: t }
  }
  return best
}

/** True when one more car fits during [start, end) within capacity. */
export function hasRoom(existing: OccupiedInterval[], start: number, end: number, capacity = WORKSHOP_CAPACITY): boolean {
  return peakConcurrent(existing, start, end, 1) <= capacity
}

/**
 * First start time (from `from`, scanned every 15 minutes for `days` days) where
 * a job of `durationMinutes` fits. Returns null when nothing fits.
 */
export function findNearestAvailable(
  existing: OccupiedInterval[],
  from: number,
  durationMinutes: number,
  capacity = WORKSHOP_CAPACITY,
  days = 14,
): Date | null {
  const durationMs = Math.max(15, durationMinutes) * 60000
  const limit = from + days * 86400000
  // Round the scan start up to the next 15-minute mark.
  let t = Math.ceil(from / (15 * 60000)) * (15 * 60000)
  while (t <= limit) {
    if (hasRoom(existing, t, t + durationMs, capacity)) return new Date(t)
    t += 15 * 60000
  }
  return null
}

/** Cars physically in the workshop right now. */
export function inProgressNow(intervals: OccupiedInterval[], now = Date.now()): number {
  return intervals.filter((i) => i.status === 'in_progress' && i.start <= now && now < i.end).length
}

/** Bookings whose estimated finish already passed but are still in progress. */
export function isOverdue(booking: WorkshopBookingLike, now = Date.now()): boolean {
  if (booking.status !== 'in_progress') return false
  return estimatedFinish(booking).getTime() < now
}

/** "10:30 ص" style label for a HH:mm time. */
export function formatTimeLabel(time: string | null | undefined): string {
  if (!time) return ''
  const [hRaw, m] = time.split(':')
  const h = Number(hRaw)
  if (Number.isNaN(h)) return ''
  const suffix = h >= 12 ? 'م' : 'ص'
  const hour12 = h % 12 === 0 ? 12 : h % 12
  return `${hour12}:${m} ${suffix}`
}

/** "الانتهاء المتوقع: 02 يناير 12:15 م" style label from a Date. */
export function formatDateTimeLabel(date: Date): string {
  try {
    const day = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'short' }).format(date)
    const time = formatTimeLabel(`${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`)
    return `${day} · ${time}`
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ')
  }
}
