'use server'

import { requireAuth, getSupabaseAdmin } from '@/lib/auth'
import { branchScope } from '@/lib/branch'
import { logAudit } from '@/lib/audit'
import { getLateGraceMinutes, setLateGraceMinutes, getWorkshopCapacity, setWorkshopCapacity } from '@/lib/workshop-settings'
import {
  WORKSHOP_CAPACITY,
  SLOT_TIMES,
  appointmentStart,
  estimatedFinish,
  occupancyInterval,
  peakConcurrent,
  peakConcurrentDetail,
  hasRoom,
  findNearestAvailable,
  inProgressNow,
  isOverdue,
  isNoShow,
  minutesLate,
  upsertWorkshopMarker,
  parseWorkshopMarker,
  formatDateTimeLabel,
  type OccupiedInterval,
  type WorkshopBookingLike,
} from '@/lib/workshop'

type Admin = ReturnType<typeof getSupabaseAdmin>

type Row = WorkshopBookingLike & {
  branch_id: string | null
  service_id?: string | null
  customer?: { full_name: string } | { full_name: string }[] | null
  service?: { duration_minutes: number | null } | { duration_minutes: number | null }[] | null
  booking_items?: Array<{ service?: { duration_minutes: number | null } | { duration_minutes: number | null }[] | null }> | null
}

function first<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? (value[0] ?? null) : value
}

/** Total estimated minutes: the saved appointment window when present,
 * otherwise the main service + every extra service. */
function durationOf(row: Row): number {
  const marker = parseWorkshopMarker(row.admin_notes)
  if (marker) {
    const fromMarker = Math.round((marker.end.getTime() - marker.start.getTime()) / 60000)
    if (fromMarker > 0) return fromMarker
  }
  const main = first(row.service)?.duration_minutes || 0
  const extras = (row.booking_items || []).reduce(
    (sum, item) => sum + (first(item.service)?.duration_minutes || 0),
    0,
  )
  const total = main + extras
  return total > 0 ? total : 60
}

async function requireUser(perm: string) {
  const user = await requireAuth()
  if (!user.permissions.includes(perm)) return null
  return user
}

async function fetchWorkshopRows(admin: Admin, branchId: string | null): Promise<Row[]> {
  let q = admin
    .from('bookings')
    .select(`
      id, status, preferred_date, preferred_time, created_at, admin_notes, branch_id, service_id,
      customer:customers(full_name),
      service:services(duration_minutes),
      booking_items(service:services(duration_minutes))
    `)
    .in('status', ['new', 'contacted', 'in_progress'])
    .order('created_at', { ascending: false })
    .limit(500)
  if (branchId) q = q.eq('branch_id', branchId)
  const { data } = await q
  return (data || []) as unknown as Row[]
}

function toIntervals(rows: Row[], excludeBookingId?: string, graceMinutes = 20): OccupiedInterval[] {
  const now = Date.now()
  return rows
    .filter((row) => row.id !== excludeBookingId)
    .map((row) => occupancyInterval({ ...row, duration_minutes: durationOf(row) }, now, graceMinutes))
}

function nameOf(row: Row): string {
  return first(row.customer)?.full_name || 'عميل'
}

// ============================================================
// Workshop status (header indicator + overdue alerts)
// Per branch: the capacity belongs to each branch, so a super admin
// (who sees every branch) gets one row per branch instead of one total.
// ============================================================
export interface WorkshopBranchStatus {
  branchId: string | null
  branchName: string
  inProgressNow: number
  occupiedNow: number
  capacity: number
  overdue: Array<{ id: string; customerName: string; expectedFinishLabel: string }>
  noShows: Array<{ id: string; customerName: string; minutesLate: number; appointmentLabel: string }>
}

export async function getWorkshopStatus(): Promise<{
  success: boolean
  data?: {
    branches: WorkshopBranchStatus[]
    capacity: number
    graceMinutes: number
  }
  error?: string
}> {
  try {
    const user = await requireUser('bookings:read')
    if (!user) return { success: false, error: 'غير مصرح' }

    const admin = getSupabaseAdmin()
    const scopedBranch = branchScope(user)
    const graceMinutes = await getLateGraceMinutes()
    const capacity = await getWorkshopCapacity()
    const now = Date.now()

    // Which branches should be reported?
    let branches: Array<{ id: string | null; name: string }> = []
    if (scopedBranch) {
      const { data: branchRow } = await admin
        .from('branches')
        .select('id, name')
        .eq('id', scopedBranch)
        .maybeSingle()
      branches = [{ id: scopedBranch, name: (branchRow as { name?: string } | null)?.name || 'فرعي' }]
    } else {
      const { data: branchRows } = await admin
        .from('branches')
        .select('id, name')
        .eq('is_active', true)
        .order('created_at')
      branches = (branchRows || []).map((b) => ({ id: b.id as string, name: b.name as string }))
    }

    const statuses: WorkshopBranchStatus[] = []
    for (const branch of branches) {
      const rows = await fetchWorkshopRows(admin, branch.id)
      const intervals = toIntervals(rows, undefined, graceMinutes)
      const occupiedNow = intervals.filter((i) => i.start <= now && now < i.end).length

      const overdue = rows
        .filter((row) => isOverdue({ ...row, duration_minutes: durationOf(row) }, now))
        .slice(0, 4)
        .map((row) => ({
          id: row.id,
          customerName: nameOf(row),
          expectedFinishLabel: formatDateTimeLabel(estimatedFinish({ ...row, duration_minutes: durationOf(row) })),
        }))

      const noShows = rows
        .filter((row) => isNoShow({ ...row, duration_minutes: durationOf(row) }, now, graceMinutes))
        .slice(0, 4)
        .map((row) => ({
          id: row.id,
          customerName: nameOf(row),
          minutesLate: minutesLate({ ...row, duration_minutes: durationOf(row) }, now),
          appointmentLabel: formatDateTimeLabel(appointmentStart(row)),
        }))

      statuses.push({
        branchId: branch.id,
        branchName: branch.name,
        inProgressNow: inProgressNow(intervals, now),
        occupiedNow,
        capacity,
        overdue,
        noShows,
      })
    }

    return {
      success: true,
      data: { branches: statuses, capacity, graceMinutes },
    }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

// ============================================================
// Day availability for the appointment picker
// ============================================================
export async function getDayAvailability(input: {
  date: string
  durationMinutes: number
  branchId?: string | null
  excludeBookingId?: string
}): Promise<{
  success: boolean
  data?: {
    capacity: number
    slots: Array<{
      time: string
      occupied: number
      peak: number
      peakAt: string
      available: boolean
      remaining: number
      reason?: 'capacity' | 'same_service'
    }>
  }
  error?: string
}> {
  try {
    const user = await requireUser('bookings:read')
    if (!user) return { success: false, error: 'غير مصرح' }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { success: false, error: 'تاريخ غير صحيح' }

    const admin = getSupabaseAdmin()
    const branchId = input.branchId ?? branchScope(user)
    const graceMinutes = await getLateGraceMinutes()
    const capacity = await getWorkshopCapacity()
    const rows = await fetchWorkshopRows(admin, branchId)
    const intervals = toIntervals(rows, input.excludeBookingId, graceMinutes)
    const durationMs = Math.max(15, input.durationMinutes || 60) * 60000

    const slots = SLOT_TIMES.map((time) => {
      const start = new Date(`${input.date}T${time}:00`).getTime()
      const end = start + durationMs
      const occupied = peakConcurrent(intervals, start, start + 1, 0)
      const detail = peakConcurrentDetail(intervals, start, end, 1)
      const fits = hasRoom(intervals, start, end, capacity)
      return {
        time,
        occupied,
        peak: detail.count,
        peakAt: `${String(new Date(detail.at).getHours()).padStart(2, '0')}:${String(new Date(detail.at).getMinutes()).padStart(2, '0')}`,
        available: fits,
        remaining: Math.max(0, capacity - occupied),
        reason: fits ? undefined : ('capacity' as const),
      }
    })

    return { success: true, data: { capacity, slots } }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

// ============================================================
// Check one proposed appointment (used live inside the modal)
// ============================================================
async function evaluateSlot(
  admin: Admin,
  bookingId: string,
  date: string,
  time: string,
  durationMinutes: number,
): Promise<{
  error?: string
  branchId?: string | null
  available?: boolean
  peak?: number
  capacity?: number
  nearest?: { date: string; time: string } | null
  inProgressNow?: number
  occupiedNow?: number
}> {
  const { data: booking } = await admin
    .from('bookings')
    .select('id, branch_id, service_id, admin_notes, created_at, preferred_date, preferred_time, status')
    .eq('id', bookingId)
    .maybeSingle()
  if (!booking) return { error: 'الحجز غير موجود' }

  const bookingRow = booking as { branch_id: string | null; service_id: string | null }
  const branchId = bookingRow.branch_id
  const graceMinutes = await getLateGraceMinutes()
  const capacity = await getWorkshopCapacity()
  const rows = await fetchWorkshopRows(admin, branchId)
  const intervals = toIntervals(rows, bookingId, graceMinutes)
  const start = new Date(`${date}T${time}:00`).getTime()
  if (Number.isNaN(start)) return { error: 'موعد غير صحيح' }
  const end = start + Math.max(15, durationMinutes || 60) * 60000
  const now = Date.now()

  const peak = peakConcurrent(intervals, start, end, 1)
  const available = peak <= capacity
  let nearest: { date: string; time: string } | null = null
  if (!available) {
    const found = findNearestAvailable(intervals, Math.max(start, now), Math.max(15, durationMinutes || 60), capacity)
    if (found) {
      nearest = {
        date: `${found.getFullYear()}-${String(found.getMonth() + 1).padStart(2, '0')}-${String(found.getDate()).padStart(2, '0')}`,
        time: `${String(found.getHours()).padStart(2, '0')}:${String(found.getMinutes()).padStart(2, '0')}`,
      }
    }
  }

  return {
    branchId,
    available,
    peak,
    nearest,
    inProgressNow: inProgressNow(intervals, now),
    occupiedNow: intervals.filter((i) => i.start <= now && now < i.end).length,
    capacity,
  }
}

export async function checkAppointment(input: {
  bookingId: string
  date: string
  time: string
  durationMinutes: number
}): Promise<{
  success: boolean
  data?: {
    available: boolean
    peak: number
    capacity: number
    nearest: { date: string; time: string } | null
    inProgressNow: number
    occupiedNow: number
  }
  error?: string
}> {
  try {
    const user = await requireUser('bookings:read')
    if (!user) return { success: false, error: 'غير مصرح' }
    const admin = getSupabaseAdmin()
    const result = await evaluateSlot(admin, input.bookingId, input.date, input.time, input.durationMinutes)
    if (result.error) return { success: false, error: result.error }
    return {
      success: true,
      data: {
        available: !!result.available,
        peak: result.peak ?? 0,
        capacity: result.capacity ?? 5,
        nearest: result.nearest ?? null,
        inProgressNow: result.inProgressNow ?? 0,
        occupiedNow: result.occupiedNow ?? 0,
      },
    }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

// ============================================================
// Save the appointment (with manager override when the slot is busy)
// ============================================================
export async function saveAppointment(input: {
  bookingId: string
  date: string
  time: string
  durationMinutes: number
  force?: boolean
}): Promise<{
  success: boolean
  needsConfirm?: boolean
  message?: string
  nearest?: { date: string; time: string } | null
  error?: string
}> {
  try {
    const user = await requireUser('bookings:update')
    if (!user) return { success: false, error: 'غير مصرح' }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { success: false, error: 'تاريخ غير صحيح' }
    if (!/^\d{2}:\d{2}$/.test(input.time)) return { success: false, error: 'وقت غير صحيح' }
    const duration = Math.max(15, Math.min(input.durationMinutes || 60, 60 * 24 * 60))

    const admin = getSupabaseAdmin()
    const check = await evaluateSlot(admin, input.bookingId, input.date, input.time, duration)
    if (check.error) return { success: false, error: check.error }

    if (!check.available && !input.force) {
      return {
        success: false,
        needsConfirm: true,
        message: `هذا الوقت غير متاح , بيكون بالمركز ${check.peak} سيارات خلال هذه الفترة (الحد الأقصى ${check.capacity} , الرقم المسجل كحد أقصى). تقدر تسجله بموافقتك كمدير , هل أنت متأكد؟`,
        nearest: check.nearest ?? null,
      }
    }

    const { data: booking } = await admin
      .from('bookings')
      .select('id, admin_notes')
      .eq('id', input.bookingId)
      .maybeSingle()
    if (!booking) return { success: false, error: 'الحجز غير موجود' }

    const start = new Date(`${input.date}T${input.time}:00`)
    const end = new Date(start.getTime() + duration * 60000)
    const adminNotes = upsertWorkshopMarker((booking as { admin_notes: string | null }).admin_notes, start, end)

    const { error } = await admin
      .from('bookings')
      .update({
        preferred_date: input.date,
        preferred_time: input.time,
        admin_notes: adminNotes,
        updated_at: new Date().toISOString(),
      })
      .eq('id', input.bookingId)
    if (error) {
      // 23505 = uniq_booking_active_slot: same service already booked exactly here.
      if ((error as { code?: string }).code === '23505') {
        return { success: false, error: 'نفس الخدمة محجوزة بالفعل بهذا الوقت في هذا الفرع — اختر وقتاً آخر' }
      }
      return { success: false, error: 'تعذر حفظ الموعد' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: input.force && !check.available ? 'booking_appointment_override' : 'booking_appointment_set',
      resourceType: 'bookings',
      resourceId: input.bookingId,
      newValues: {
        date: input.date,
        time: input.time,
        duration_minutes: duration,
        forced: !!(input.force && !check.available),
        peak: check.peak,
      },
    })

    return { success: true }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

// ============================================================
// Adjust the expected finish of a car already in the workshop
// ============================================================
export async function updateExpectedFinish(input: {
  bookingId: string
  date: string
  time: string
}): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requireUser('bookings:update')
    if (!user) return { success: false, error: 'غير مصرح' }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return { success: false, error: 'تاريخ غير صحيح' }
    if (!/^\d{2}:\d{2}$/.test(input.time)) return { success: false, error: 'وقت غير صحيح' }

    const admin = getSupabaseAdmin()
    const { data: booking } = await admin
      .from('bookings')
      .select('id, admin_notes, created_at, preferred_date, preferred_time, status')
      .eq('id', input.bookingId)
      .maybeSingle()
    if (!booking) return { success: false, error: 'الحجز غير موجود' }

    const row = booking as unknown as Row
    const start = appointmentStart(row)
    const newEnd = new Date(`${input.date}T${input.time}:00`)
    if (Number.isNaN(newEnd.getTime())) return { success: false, error: 'وقت غير صحيح' }
    if (newEnd.getTime() <= start.getTime()) {
      return { success: false, error: 'الانتهاء المتوقع يجب أن يكون بعد موعد الحضور' }
    }

    const adminNotes = upsertWorkshopMarker(row.admin_notes, start, newEnd)
    const { error } = await admin
      .from('bookings')
      .update({ admin_notes: adminNotes, updated_at: new Date().toISOString() })
      .eq('id', input.bookingId)
    if (error) return { success: false, error: 'تعذر تحديث وقت الانتهاء' }

    await logAudit({
      userId: user.auth_user_id,
      action: 'booking_expected_finish_updated',
      resourceType: 'bookings',
      resourceId: input.bookingId,
      newValues: { expected_finish: `${input.date} ${input.time}` },
    })

    return { success: true }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

/** Current stored appointment + expected finish for a booking (for the UI). */
export async function getBookingWorkshopInfo(bookingId: string): Promise<{
  success: boolean
  data?: {
    appointmentDate: string | null
    appointmentTime: string | null
    expectedFinishLabel: string | null
    durationMinutes: number
    inProgressNow: number
    occupiedNow: number
    capacity: number
  }
  error?: string
}> {
  try {
    const user = await requireUser('bookings:read')
    if (!user) return { success: false, error: 'غير مصرح' }
    const admin = getSupabaseAdmin()
    const { data: booking } = await admin
      .from('bookings')
      .select(`
        id, status, preferred_date, preferred_time, created_at, admin_notes, branch_id,
        service:services(duration_minutes),
        booking_items(service:services(duration_minutes))
      `)
      .eq('id', bookingId)
      .maybeSingle()
    if (!booking) return { success: false, error: 'الحجز غير موجود' }

    const row = booking as unknown as Row
    const minutes = durationOf(row)
    const graceMinutes = await getLateGraceMinutes()
    const capacity = await getWorkshopCapacity()
    const rows = await fetchWorkshopRows(admin, row.branch_id)
    const intervals = toIntervals(rows, bookingId, graceMinutes)
    const now = Date.now()
    const marker = parseWorkshopMarker(row.admin_notes)

    return {
      success: true,
      data: {
        appointmentDate: marker
          ? `${marker.start.getFullYear()}-${String(marker.start.getMonth() + 1).padStart(2, '0')}-${String(marker.start.getDate()).padStart(2, '0')}`
          : row.preferred_date,
        appointmentTime: marker
          ? `${String(marker.start.getHours()).padStart(2, '0')}:${String(marker.start.getMinutes()).padStart(2, '0')}`
          : (row.preferred_time ? String(row.preferred_time).slice(0, 5) : null),
        expectedFinishLabel: formatDateTimeLabel(estimatedFinish({ ...row, duration_minutes: minutes })),
        durationMinutes: minutes,
        inProgressNow: inProgressNow(intervals, now),
        occupiedNow: intervals.filter((i) => i.start <= now && now < i.end).length,
        capacity,
      },
    }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

// ============================================================
// Center load for one booking's branch (used before a car enters service)
// ============================================================
export async function getCenterLoadForBooking(bookingId: string): Promise<{
  success: boolean
  data?: { occupiedNow: number; inProgressNow: number; capacity: number; branchName: string }
  error?: string
}> {
  try {
    const user = await requireUser('bookings:read')
    if (!user) return { success: false, error: 'غير مصرح' }

    const admin = getSupabaseAdmin()
    const { data: booking } = await admin
      .from('bookings')
      .select('id, branch_id')
      .eq('id', bookingId)
      .maybeSingle()
    if (!booking) return { success: false, error: 'الحجز غير موجود' }

    const branchId = (booking as { branch_id: string | null }).branch_id
    const scoped = branchScope(user)
    // A branch user may only read their own branch's load.
    if (scoped && branchId && scoped !== branchId) {
      return { success: false, error: 'غير مصرح' }
    }

    const graceMinutes = await getLateGraceMinutes()
    const capacity = await getWorkshopCapacity()
    const rows = await fetchWorkshopRows(admin, branchId)
    const now = Date.now()
    const intervals = toIntervals(rows, bookingId, graceMinutes)
    const occupiedNow = intervals.filter((i) => i.start <= now && now < i.end).length

    let branchName = 'الفرع'
    if (branchId) {
      const { data: branchRow } = await admin.from('branches').select('name').eq('id', branchId).maybeSingle()
      branchName = (branchRow as { name?: string } | null)?.name || branchName
    }

    return {
      success: true,
      data: {
        occupiedNow,
        inProgressNow: inProgressNow(intervals, now),
        capacity,
        branchName,
      },
    }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

// ============================================================
// Workshop settings (editable from الإعدادات → إعدادات المركز)
// ============================================================
export async function getWorkshopSettings(): Promise<{
  success: boolean
  capacity: number
  graceMinutes: number
  error?: string
}> {
  try {
    const user = await requireAuth()
    if (!user || !user.permissions.includes('settings:read')) {
      return { success: false, capacity: 5, graceMinutes: 20, error: 'غير مصرح' }
    }
    const [capacity, graceMinutes] = await Promise.all([getWorkshopCapacity(), getLateGraceMinutes()])
    return { success: true, capacity, graceMinutes }
  } catch {
    return { success: false, capacity: 5, graceMinutes: 20, error: 'حدث خطأ غير متوقع' }
  }
}

export async function updateWorkshopSettings(input: {
  capacity: number
  graceMinutes: number
}): Promise<{ success: boolean; error?: string }> {
  try {
    const user = await requireAuth()
    if (!user || !user.permissions.includes('settings:update')) {
      return { success: false, error: 'غير مصرح' }
    }
    const capacityResult = await setWorkshopCapacity(input.capacity, user.auth_user_id)
    if (!capacityResult.success) return capacityResult
    const graceResult = await setLateGraceMinutes(input.graceMinutes, user.auth_user_id)
    if (!graceResult.success) return graceResult
    await logAudit({
      userId: user.auth_user_id,
      action: 'workshop_settings_updated',
      resourceType: 'settings',
      resourceId: 'workshop',
      newValues: { capacity: input.capacity, grace_minutes: input.graceMinutes },
    })
    return { success: true }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}
