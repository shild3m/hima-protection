'use server'

import { z } from 'zod'
import { createClient } from '@/utils/supabase/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { requireAuth } from '@/lib/auth'
import { availableBookingStatuses, pickLiveInvoice } from '@/lib/booking-flow'
import { checkRateLimit } from '@/lib/rate-limit'
import { logAudit } from '@/lib/audit'
import { createNotificationsForRole } from '@/app/actions/notifications'

export interface AdminBookingInput {
  customerName: string
  customerPhone: string
  customerEmail?: string
  serviceId: string
  serviceIds?: string[]
  preferredDate?: string
  preferredTime?: string
  notes?: string
}

const PAGE_SIZE = 20
const MAX_PAGE_SIZE = 50

function sanitizeError(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues[0]?.message || 'بيانات غير صحيحة'
  }
  return 'حدث خطأ غير متوقع'
}

function sanitizeSearch(input: string): string {
  return input.trim()
    .replace(/,/g, '')
    .replace(/\(/g, '')
    .replace(/\)/g, '')
    .replace(/\./g, '')
    .replace(/\*/g, '')
    .replace(/%/g, '\\%')
    .replace(/_/g, '\\_')
}

function validatePage(value: unknown): number {
  const num = Number(value)
  if (!Number.isFinite(num) || num < 1) return 1
  return Math.floor(num)
}

function validatePageSize(value: unknown): number {
  const num = Number(value)
  if (!Number.isFinite(num) || num < 1) return PAGE_SIZE
  return Math.min(Math.floor(num), MAX_PAGE_SIZE)
}

function formatInventoryShortage(result: { error?: string; shortages?: Array<{ name?: string; required?: number; available?: number; unit?: string }> } | null, rpcError?: { message?: string } | null): string {
  const shortages = result?.shortages || []
  if (shortages.length > 0) {
    // Compact single line: «المخزون غير كافٍ: فيلمCS — مطلوب 15، متاح 3»
    const details = shortages
      .map(item => `${item.name || 'مادة'} — مطلوب ${item.required ?? 0}، متاح ${item.available ?? 0}`)
      .join('، ')
    return `المخزون غير كافٍ: ${details}`
  }

  const raw = result?.error || rpcError?.message || ''
  const match = raw.match(/INSUFFICIENT_STOCK\|([^|]+)\|([0-9.]+)\|([0-9.]+)/i)
  if (match) {
    return `المخزون غير كافٍ: ${match[1].trim()} — مطلوب ${match[2]}، متاح ${match[3]}`
  }
  return raw.includes('INSUFFICIENT_STOCK')
    ? 'المخزون غير كافٍ للمواد المطلوبة'
    : raw || 'تعذر التحقق من المخزون'
}

const StatusSchema = z.enum([
  'new', 'contacted', 'in_progress', 'completed', 'cancelled',
])

export async function getBookings(
  search?: string,
  status?: string,
  page?: number,
  pageSize?: number,
) {
  const user = await requireAuth()
  if (!user.permissions.includes('bookings:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const currentPage = validatePage(page)
  const size = validatePageSize(pageSize)
  const from = (currentPage - 1) * size
  const to = from + size - 1

  try {
    const supabase = await createClient()

    /**
     * `!inner` is only added for the search branches: it is what makes an
     * embedded filter restrict the parent rows (and keeps `count` exact). The
     * normal listing keeps the plain join so a user who can read bookings but
     * not customers still sees their rows.
     */
    const buildQuery = (inner: 'customer' | 'vehicle' | null = null) => {
      const customerRel = inner === 'customer' ? 'customers!inner' : 'customers'
      const vehicleRel = inner === 'vehicle' ? 'vehicles!inner' : 'vehicles'

      let query = supabase
        .from('bookings')
        .select(`
          *,
          customer:${customerRel}(id, full_name, phone),
          vehicle:${vehicleRel}(id, make, model, year, plate_number),
          service:services(id, name, base_price),
          booking_items:booking_items(id, service_id, quantity, unit_price, total, service:services(name)),
          invoices(id, invoice_number, status, total, paid_amount, created_at),
          booking_status_history(created_at, new_status)
        `, { count: 'exact' })
        .order('created_at', { ascending: false })

      if (status && status !== 'all') {
        query = query.eq('status', status)
      }

      return query
    }

    /**
     * PostgREST rejects `or=(customer.full_name,vehicle.make)` (PGRST100), so the
     * search runs as two parallel branches over the embedded resources — same
     * round-trip cost as one query, then merged/deduped here.
     */
    const runQuery = async (): Promise<{
      data: any[] | null
      error: { message?: string } | null
      count: number | null
    }> => {
      if (!search || !search.trim()) {
        return buildQuery().range(from, to)
      }

      const sanitized = sanitizeSearch(search)
      const [byCustomer, byVehicle] = await Promise.all([
        buildQuery('customer')
          .range(0, to)
          .or(`full_name.ilike.%${sanitized}%,phone.ilike.%${sanitized}%`, {
            referencedTable: 'customer',
          }),
        buildQuery('vehicle')
          .range(0, to)
          .or(
            `make.ilike.%${sanitized}%,model.ilike.%${sanitized}%,plate_number.ilike.%${sanitized}%`,
            { referencedTable: 'vehicle' }
          ),
      ])

      const error = byCustomer.error || byVehicle.error
      if (error) return { data: null, error, count: null }

      const seen = new Set<string>()
      const merged = [
        ...((byCustomer.data || []) as any[]),
        ...((byVehicle.data || []) as any[]),
      ].filter((row) => {
        const id = String(row.id)
        if (seen.has(id)) return false
        seen.add(id)
        return true
      })

      merged.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))

      return {
        data: merged.slice(from, to + 1),
        error: null,
        // Upper bound: a row matching both branches is counted twice.
        count: (byCustomer.count || 0) + (byVehicle.count || 0),
      }
    }

    // This used to be four sequential round trips (bookings → staff names →
    // status history → invoices). History and invoices now come embedded in the
    // main query, and the staff lookup runs in parallel with it.
    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    const [bookingsRes, staffRes] = await Promise.all([
      runQuery(),
      admin.from('staff').select('user_id, full_name'),
    ])

    const { data, error, count } = bookingsRes

    if (error) {
      console.error('Get bookings error:', error)
      return { success: false as const, error: 'تعذر جلب الحجوزات' }
    }

    const creatorNames: Record<string, string> = {}
    for (const s of staffRes.data || []) {
      if (s.user_id) creatorNames[s.user_id] = s.full_name
    }

    const rows = data || []
    const mapped = rows.map((row) => {
      const { invoices, booking_status_history, ...booking } = row
      const history = (booking_status_history || []) as { created_at: string; new_status: string }[]

      let serviceDate = booking.service_date as string | null
      if (booking.status === 'completed') {
        let latest = ''
        for (const h of history) {
          if (h.new_status === 'completed' && h.created_at > latest) latest = h.created_at
        }
        if (latest) serviceDate = latest.slice(0, 10)
      }

      const invoiceRows = Array.isArray(invoices) ? invoices : invoices ? [invoices] : []
      const invoice = pickLiveInvoice(invoiceRows as Array<{
        id: string
        invoice_number: string
        status: string
        total: number
        paid_amount: number
        created_at?: string | null
      }>)

      return {
        ...booking,
        service_date: serviceDate,
        created_by_name: booking.created_by ? creatorNames[booking.created_by] || null : null,
        linked_invoice: invoice
          ? {
              id: invoice.id,
              invoice_number: invoice.invoice_number,
              status: invoice.status,
              total: invoice.total,
              paid_amount: invoice.paid_amount,
            }
          : null,
      }
    })

    return {
      success: true as const,
      data: mapped,
      pagination: {
        page: currentPage,
        pageSize: size,
        total: count || 0,
        totalPages: Math.ceil((count || 0) / size),
      },
    }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function getBooking(id: string) {
  const user = await requireAuth()
  if (!user.permissions.includes('bookings:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('bookings')
      .select(`
        *,
        customer:customers(id, full_name, phone, email),
        vehicle:vehicles(id, make, model, year, color, plate_number, vin),
        service:services(id, name, base_price, duration_minutes),
        booking_items(*, service:services(id, name, base_price))
      `)
      .eq('id', id)
      .single()

    if (error || !data) {
      return { success: false as const, error: 'الحجز غير موجود' }
    }

    const { data: history } = await supabase
      .from('booking_status_history')
      .select('*')
      .eq('booking_id', id)
      .order('created_at', { ascending: true })

    const historyRows = history || []
    const changedByIds = [...new Set([
      ...historyRows.map(h => h.changed_by).filter(Boolean),
      data.created_by,
    ].filter(Boolean))] as string[]
    let staffNames: Record<string, string> = {}
    if (changedByIds.length > 0) {
      const admin = createAdminClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!
      )
      const { data: staffRows } = await admin
        .from('staff')
        .select('user_id, full_name')
        .in('user_id', changedByIds)
      if (staffRows) {
        staffNames = Object.fromEntries(staffRows.map(s => [s.user_id, s.full_name]))
      }
    }
    const enrichedHistory = historyRows.map(h => ({
      ...h,
      changed_by_name: h.changed_by ? staffNames[h.changed_by] || null : null,
    }))

    const { data: linkedInvoices } = await supabase
      .from('invoices')
      .select('id, invoice_number, status, total, paid_amount, created_at')
      .eq('booking_id', id)
      .order('created_at', { ascending: false })

    const linkedInvoice = pickLiveInvoice(linkedInvoices as Array<{
      id: string
      invoice_number: string
      status: string
      total: number
      paid_amount: number
      created_at?: string | null
    }> | null)

    return { success: true as const, data: { ...data, status_history: enrichedHistory, created_by_name: data.created_by ? staffNames[data.created_by] || null : null, linked_invoice: linkedInvoice || null } }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

type UpdateBookingStatusResult =
  | { success: true; data: Record<string, unknown>; invoiceWarning: string | null }
  | { success: false; error: string; inventoryShortage?: true }

/**
 * Data staff must complete when a booking enters service — this is the moment
 * a vehicle is registered. The serial number is the identity: same serial =>
 * same vehicle (the plate may change), missing serial => no registration.
 */
export type VehicleCompletionInput = {
  vin: string
  make: string
  model: string
  size?: 'small' | 'medium' | 'large'
  year?: number | null
  color?: string | null
  plate_number?: string | null
}

const getAdminClient = () => createAdminClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

/**
 * Finds the vehicle that already owns this serial number.
 * Uses the `vehicles_by_serial` helper (RLS respected), and falls back to a
 * local comparison when that helper is not deployed yet.
 */
async function findVehicleBySerial(serial: string): Promise<{ id: string; plate_number: string | null } | null> {
  const admin = getAdminClient()
  try {
    const { data, error } = await admin.rpc('vehicles_by_serial', { p_serial: serial })
    if (error) throw error
    const row = Array.isArray(data) ? data[0] : data
    if (row) return row as { id: string; plate_number: string | null }
  } catch {
    // Helper not deployed yet — fall back to a local comparison.
    const { data } = await admin.from('vehicles').select('id, vin, plate_number').limit(1000)
    const target = serial.trim().replace(/[\s-]/g, '').toLowerCase()
    const row = (data || []).find(
      (v) => String(v.vin || '').trim().replace(/[\s-]/g, '').toLowerCase() === target,
    )
    if (row) return row as { id: string; plate_number: string | null }
  }
  return null
}

export async function updateBookingStatus(
  id: string,
  newStatus: string,
  notes?: string,
  warrantyInput?: { years?: number; noWarranty?: boolean },
  paymentInput?: { method: string; type: 'full' | 'deposit'; amount?: number },
  vehicleInput?: VehicleCompletionInput,
): Promise<UpdateBookingStatusResult> {
  const user = await requireAuth()
  if (!user.permissions.includes('bookings:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const rl = await checkRateLimit('bookings:update')
  if (!rl.ok) return { success: false as const, error: rl.error || 'محاولات كثيرة — حاول لاحقًا' }

  const statusResult = StatusSchema.safeParse(newStatus)
  if (!statusResult.success) {
    return { success: false as const, error: 'حالة الحجز غير صحيحة' }
  }

  try {
    const supabase = await createClient()

    const { data: existing } = await supabase
      .from('bookings')
      .select('id, status, customer_id, vehicle_id, warranty_start_date, warranty_end_date')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return { success: false as const, error: 'الحجز غير موجود' }
    }

    // Super-admin: bypass normal transition rules — can change to any
    // non-completed status from any status (except completed is terminal).
    const allowed = availableBookingStatuses(
      existing.status,
      user.role_name === 'super_admin',
    )

    if (!allowed.includes(newStatus)) {
      return {
        success: false as const,
        error: `لا يمكن تغيير الحالة من "${existing.status}" إلى "${newStatus}"`,
      }
    }

    let reservedForTransition = false

    // ── Vehicle registration ──────────────────────────────────────────
    // "new" / "contacted" never register a car. The car appears only when the
    // booking enters service, and only with its serial number — the serial
    // number is the identity (same serial = same car, plate may change).
    const getAdmin = getAdminClient

    let registeredVehicleId: string | null = null // created during this call
    let targetVehicleId: string | null = (existing.vehicle_id as string | null) || null

    const findBySerial = findVehicleBySerial

    // Reserving materials happens before this block, so any early return here
    // must give the reservation back (same rule as the failed status update).
    const releaseOwnReservation = async () => {
      if (!reservedForTransition) return
      if (existing.status === 'in_progress' || existing.status === 'completed') return
      try { await supabase.rpc('release_booking_materials', { p_booking_id: id }) } catch { /* best effort */ }
    }

    if (newStatus === 'in_progress') {
      if (vehicleInput) {
        const serial = (vehicleInput.vin || '').trim()
        const make = (vehicleInput.make || '').trim()
        const model = (vehicleInput.model || '').trim()

        if (!serial || !make || !model) {
          await releaseOwnReservation()
          return {
            success: false as const,
            error: 'أكمل بيانات السيارة: الرقم التسلسلي والشركة الصانعة ونوع السيارة مطلوبة',
          }
        }

        // Digits only — same rule as the vehicle forms.
        if (!/^[0-9]+$/.test(serial)) {
          await releaseOwnReservation()
          return { success: false as const, error: 'الرقم التسلسلي يقبل أرقاماً فقط' }
        }

        const match = await findBySerial(serial)
        const admin = getAdmin()

        if (match) {
          // Known serial => same car, even with a brand-new plate.
          targetVehicleId = match.id
          const newPlate = vehicleInput.plate_number?.trim() || null
          if (newPlate && match.plate_number && newPlate !== match.plate_number) {
            const { data: full } = await admin
              .from('vehicles')
              .select('previous_plates')
              .eq('id', match.id)
              .maybeSingle()
            const history = Array.isArray(full?.previous_plates)
              ? [...(full.previous_plates as string[])]
              : []
            if (!history.includes(match.plate_number)) history.push(match.plate_number)
            await admin
              .from('vehicles')
              .update({ plate_number: newPlate, previous_plates: history, updated_at: new Date().toISOString() })
              .eq('id', match.id)
          }
        } else {
          const { data: created, error: createError } = await admin
            .from('vehicles')
            .insert({
              customer_id: existing.customer_id,
              make,
              model,
              size: vehicleInput.size || 'medium',
              year: vehicleInput.year ?? null,
              color: vehicleInput.color?.trim() || null,
              plate_number: vehicleInput.plate_number?.trim() || null,
              vin: serial,
              status: 'tentative',
              is_active: true,
            })
            .select('id')
            .single()

          if (createError || !created) {
            console.error('Register vehicle for booking error:', createError)
            if (createError?.code === '23505') {
              await releaseOwnReservation()
              return { success: false as const, error: 'هذا الرقم التسلسلي مسجّل لسيارة أخرى' }
            }
            await releaseOwnReservation()
            return { success: false as const, error: 'تعذر تسجيل السيارة' }
          }

          registeredVehicleId = created.id
          targetVehicleId = created.id
        }
      } else if (!targetVehicleId) {
        await releaseOwnReservation()
        return {
          success: false as const,
          error: 'أكمل بيانات السيارة أولًا (الرقم التسلسلي إلزامي) قبل بدء التنفيذ',
        }
      }
    }

    // Link the vehicle before reserving materials: required quantities depend
    // on the vehicle's size, and a booking created from the browser has no
    // vehicle yet when the completion popup is submitted.
    const linkedVehicleForTransition =
      newStatus === 'in_progress' && !!targetVehicleId && targetVehicleId !== existing.vehicle_id

    const restoreVehicleLink = async () => {
      if (!linkedVehicleForTransition) return
      try {
        await supabase
          .from('bookings')
          .update({ vehicle_id: existing.vehicle_id ?? null })
          .eq('id', id)
      } catch { /* best effort */ }
    }

    if (linkedVehicleForTransition) {
      const { error: linkError } = await supabase
        .from('bookings')
        .update({ vehicle_id: targetVehicleId })
        .eq('id', id)
        .eq('status', existing.status)

      if (linkError) {
        if (registeredVehicleId) {
          try { await getAdmin().from('vehicles').delete().eq('id', registeredVehicleId) } catch { /* best effort */ }
        }
        return { success: false as const, error: 'تعذر ربط السيارة بالحجز' }
      }
    }

    // Reserve service materials with the final vehicle size before allowing
    // the booking to enter service. Reservation does not reduce physical
    // stock; it prevents another booking from consuming the same units.
    if (newStatus === 'in_progress' || newStatus === 'completed') {
      const { data: inventoryResult, error: inventoryError } = await supabase.rpc(
        'reserve_booking_materials',
        { p_booking_id: id },
      )

      if (inventoryError || !inventoryResult?.success) {
        await restoreVehicleLink()
        if (registeredVehicleId) {
          try { await getAdmin().from('vehicles').delete().eq('id', registeredVehicleId) } catch { /* best effort */ }
        }
        return {
          success: false as const,
          error: formatInventoryShortage(inventoryResult, inventoryError),
          inventoryShortage: true as const,
        }
      }
      reservedForTransition = true
    }

    const updatePayload: Record<string, unknown> = { status: newStatus }

    // Rolling back to "new"/"contacted" releases the registration again.
    const serviceToUnregistered =
      (existing.status === 'in_progress' || existing.status === 'completed') &&
      (newStatus === 'new' || newStatus === 'contacted')

    if (serviceToUnregistered) {
      updatePayload.vehicle_id = null
    }

    if (newStatus === 'completed' && warrantyInput) {
      if (warrantyInput.years && warrantyInput.years >= 1 && warrantyInput.years <= 10) {
        const start = todayIso()
        updatePayload.warranty_start_date = start
        updatePayload.warranty_end_date = addYears(start, warrantyInput.years)
      } else if (warrantyInput.noWarranty) {
        updatePayload.warranty_start_date = null
        updatePayload.warranty_end_date = null
      }
    }

    const { data, error } = await supabase
      .from('bookings')
      .update(updatePayload)
      .eq('id', id)
      .eq('status', existing.status)
      .select()
      .single()

    // Only release the reservation on rollback when this transition created it.
    // A booking that was already in service keeps its valid reservation if the
    // update fails (for example, a shortage while completing).
    const rollbackReservation = reservedForTransition
      && existing.status !== 'in_progress'
      && existing.status !== 'completed'

    if (error) {
      console.error('Update booking status error:', error)
      await restoreVehicleLink()
      if (registeredVehicleId) {
        try { await getAdmin().from('vehicles').delete().eq('id', registeredVehicleId) } catch { /* best effort */ }
      }
      if (rollbackReservation) {
        try { await supabase.rpc('release_booking_materials', { p_booking_id: id }) } catch { /* best effort rollback */ }
      }
      if (error.message?.includes('INSUFFICIENT_STOCK')) {
        return {
          success: false as const,
          error: formatInventoryShortage(null, error),
          inventoryShortage: true as const,
        }
      }
      return { success: false as const, error: 'تعذر تحديث حالة الحجز' }
    }

    if (!data) {
      await restoreVehicleLink()
      if (registeredVehicleId) {
        try { await getAdmin().from('vehicles').delete().eq('id', registeredVehicleId) } catch { /* best effort */ }
      }
      if (rollbackReservation) {
        try { await supabase.rpc('release_booking_materials', { p_booking_id: id }) } catch { /* best effort rollback */ }
      }
      return { success: false as const, error: 'الحجز غير موجود أو تغيرت الحالة منذ قرائتها' }
    }

    // Record the invoice/payment before the change reaches history, so a failed
    // payment can never leave a booking that "changed status but the amount did
    // not". A failed payment reverts the status change instead.
    let invoiceWarning: string | null = null
    if (newStatus === 'in_progress' || newStatus === 'completed') {
      try {
        const { ensureDraftInvoiceForBooking, createInvoiceWithPayment } = await import('@/app/actions/invoice-draft')
        const invoiceResult = paymentInput?.method
          ? await createInvoiceWithPayment(
              id,
              paymentInput.method as 'cash' | 'card' | 'bank_transfer' | 'online' | 'tabby' | 'tamara',
              paymentInput.type,
              paymentInput.amount,
            )
          : await ensureDraftInvoiceForBooking(id)

        if (!invoiceResult.success) {
          invoiceWarning = invoiceResult.error || 'تعذر إنشاء الفاتورة التلقائية'

          if (paymentInput?.method) {
            const revertPayload: Record<string, unknown> = { status: existing.status }
            // Restore the registration exactly as it was before this attempt.
            revertPayload.vehicle_id = existing.vehicle_id ?? null
            if (newStatus === 'completed') {
              revertPayload.warranty_start_date = existing.warranty_start_date ?? null
              revertPayload.warranty_end_date = existing.warranty_end_date ?? null
            }
            await supabase
              .from('bookings')
              .update(revertPayload)
              .eq('id', id)
              .eq('status', newStatus)

            if (registeredVehicleId) {
              try { await getAdmin().from('vehicles').delete().eq('id', registeredVehicleId) } catch { /* best effort */ }
            }

            if (rollbackReservation) {
              try { await supabase.rpc('release_booking_materials', { p_booking_id: id }) } catch { /* best effort */ }
            }

            return {
              success: false as const,
              error: invoiceWarning,
              ...(invoiceWarning.includes('المخزون غير كافٍ')
                ? { inventoryShortage: true as const }
                : {}),
            }
          }
        }
      } catch (e) {
        invoiceWarning = 'خطأ غير متوقع في إنشاء الفاتورة'
        console.error('Auto invoice exception for booking', id, e)
      }
    }

    if (
      newStatus !== 'in_progress' &&
      newStatus !== 'completed' &&
      (existing.status === 'in_progress' || existing.status === 'completed')
    ) {
      // Release a reservation when a super-admin moves a booking back or
      // cancels it. Consumed materials are never released here.
      const { data: releaseResult, error: releaseError } = await supabase.rpc(
        'release_booking_materials',
        { p_booking_id: id },
      )
      if (releaseError || !releaseResult?.success) {
        console.error('Release booking materials error:', releaseError || releaseResult?.error)
      }
    }

    await supabase
      .from('booking_status_history')
      .insert({
        booking_id: id,
        old_status: existing.status,
        new_status: newStatus,
        changed_by: user.auth_user_id,
        notes: notes || null,
      })

    await logAudit({
      userId: user.auth_user_id,
      action: 'booking_status_changed',
      resourceType: 'bookings',
      resourceId: id,
      oldValues: { status: existing.status },
      newValues: { status: newStatus },
    })

    // A car joins the fleet for real only when one of its bookings completes.
    if (newStatus === 'completed' && targetVehicleId) {
      try {
        await getAdmin()
          .from('vehicles')
          .update({ status: 'confirmed', updated_at: new Date().toISOString() })
          .eq('id', targetVehicleId)
      } catch (e) {
        console.error('Confirm vehicle error:', e)
      }
    }

    // Rolling back to "new"/"contacted" releases the registration: a tentative
    // car nothing references anymore disappears (it was never actually served).
    if (serviceToUnregistered && existing.vehicle_id) {
      try {
        const admin = getAdmin()
        const { count } = await admin
          .from('bookings')
          .select('id', { count: 'exact', head: true })
          .eq('vehicle_id', existing.vehicle_id)
        if ((count ?? 0) === 0) {
          const { data: vehicleRow } = await admin
            .from('vehicles')
            .select('status')
            .eq('id', existing.vehicle_id)
            .maybeSingle()
          if (vehicleRow?.status === 'tentative') {
            await admin.from('vehicles').delete().eq('id', existing.vehicle_id)
          }
        }
      } catch (e) {
        console.error('Release tentative vehicle error:', e)
      }
    }

    const STATUS_NOTIFICATIONS: Record<string, { type: string; title: string; msg: string }> = {
      cancelled: { type: 'booking_cancelled', title: 'تم إلغاء الحجز', msg: `تم إلغاء الحجز ${id.slice(0, 8)}` },
      completed: { type: 'service_completed', title: 'اكتملت الخدمة', msg: `اكتملت خدمة الحجز ${id.slice(0, 8)}` },
    }
    const notif = STATUS_NOTIFICATIONS[newStatus]
    if (notif) {
      createNotificationsForRole('bookings', 'read', notif.type, notif.title, notif.msg, 'bookings', id).catch(() => {})
    }

    // Auto draft invoice when booking enters in_progress or completed — already
    // recorded above, before history, so a failed payment rolls the change back.
    return { success: true as const, data, invoiceWarning }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function updateBookingWarranty(
  id: string,
  warrantyStart: string | null,
  warrantyEnd: string | null,
) {
  const user = await requireAuth()
  if (!user.permissions.includes('bookings:manage')) {
    return { success: false as const, error: 'غير مصرح' }
  }
  const rl = await checkRateLimit('bookings:update')
  if (!rl.ok) return { success: false as const, error: rl.error }

  try {
    const supabase = await createClient()
    const { data: existing } = await supabase
      .from('bookings')
      .select('id, status')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return { success: false as const, error: 'الحجز غير موجود' }
    }
    if (existing.status !== 'completed') {
      return { success: false as const, error: 'الضمان يُضاف فقط للحجوزات المكتملة' }
    }

    const start = warrantyStart && warrantyStart.trim() ? warrantyStart.trim() : null
    const end = warrantyEnd && warrantyEnd.trim() ? warrantyEnd.trim() : null

    if (end) {
      const endMs = new Date(end + 'T00:00:00').getTime()
      const startMs = start ? new Date(start + 'T00:00:00').getTime() : NaN
      if (Number.isNaN(endMs)) {
        return { success: false as const, error: 'تاريخ نهاية الضمان غير صحيح' }
      }
      if (!start || Number.isNaN(startMs) || startMs > endMs) {
        return { success: false as const, error: 'تاريخ بداية الضمان يجب أن يكون قبل تاريخ النهاية' }
      }
    } else if (start) {
      const startMs = new Date(start + 'T00:00:00').getTime()
      if (Number.isNaN(startMs)) {
        return { success: false as const, error: 'تاريخ بداية الضمان غير صحيح' }
      }
    }

    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )
    const { data, error } = await admin
      .from('bookings')
      .update({ warranty_start_date: start, warranty_end_date: end })
      .eq('id', id)
      .select()
      .single()

    if (error) {
      console.error('Update booking warranty error:', error)
      return { success: false as const, error: 'تعذر تحديث الضمان' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'booking_warranty_updated',
      resourceType: 'bookings',
      resourceId: id,
      newValues: { warranty_start_date: start, warranty_end_date: end },
    })

    return { success: true as const, data }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function getBookingStats() {
  const user = await requireAuth()
  if (!user.permissions.includes('bookings:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  try {
    const supabase = await createClient()

    const ALL_STATUSES = ['new', 'contacted', 'in_progress', 'completed', 'cancelled'] as const
    const counts: Record<string, number> = {}

    // HEAD count queries return a count with no rows, so the payload no longer
    // grows with the table (it used to select every booking and count in JS).
    const results = await Promise.all([
      ...ALL_STATUSES.map((status) =>
        supabase.from('bookings').select('*', { count: 'exact', head: true }).eq('status', status)
      ),
      supabase.from('bookings').select('*', { count: 'exact', head: true }),
    ])

    const failed = results.find((r) => r.error)
    if (failed?.error) {
      console.error('Get booking stats error:', failed.error)
      return { success: false as const, error: 'تعذر جلب إحصائيات الحجوزات' }
    }

    ALL_STATUSES.forEach((status, i) => { counts[status] = results[i].count || 0 })
    const total = results[results.length - 1].count || 0

    return {
      success: true as const,
      data: { counts, total },
    }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

function normalizePhone(phone: string): string {
  return phone.replace(/[^0-9]/g, '')
}

function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function addYears(iso: string, years: number): string {
  const [y, m, dd] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, dd))
  date.setUTCFullYear(date.getUTCFullYear() + years)
  date.setUTCDate(date.getUTCDate() - 1)
  return date.toISOString().slice(0, 10)
}

export async function adminCreateBooking(input: AdminBookingInput) {
  const user = await requireAuth()
  if (!user.permissions.includes('bookings:create')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const rl = await checkRateLimit('bookings:create')
  if (!rl.ok) return { success: false as const, error: rl.error }

  const fieldErrors: Record<string, string> = {}
  if (!input.customerName || input.customerName.trim().length < 2) {
    fieldErrors.customerName = 'اسم العميل مطلوب (حرفين على الأقل)'
  }
  const normalizedPhone = normalizePhone(input.customerPhone || '')
  if (!normalizedPhone) {
    fieldErrors.customerPhone = 'رقم الجوال مطلوب'
  } else if (normalizedPhone.length !== 10) {
    fieldErrors.customerPhone = 'رقم الجوال يجب أن يتكون من 10 أرقام'
  }
  if (!input.serviceId) {
    fieldErrors.serviceId = 'يرجى اختيار الخدمة'
  }
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/
  if (input.preferredDate && !dateRegex.test(input.preferredDate)) {
    fieldErrors.preferredDate = 'صيغة التاريخ غير صحيحة'
  }
  if (Object.keys(fieldErrors).length > 0) {
    return { success: false as const, message: 'أكمل الحقول المطلوبة بشكل صحيح', fieldErrors }
  }

  // Admin walk-in bookings default to today/now when no date/time is chosen
  const preferredDate = input.preferredDate?.trim() || new Date().toISOString().slice(0, 10)
  const preferredTime = input.preferredTime?.trim() || new Date().toTimeString().slice(0, 5)

  try {
    const supabase = await createClient()

    // Inactive customers cannot get new bookings (admin must reactivate first).
    const adminCheck = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )
    const { data: existingCustomer } = await adminCheck
      .from('customers')
      .select('is_active')
      .eq('phone', normalizedPhone)
      .maybeSingle()

    if (existingCustomer && existingCustomer.is_active === false) {
      return {
        success: false as const,
        message: 'العميل معطّل — فعّله أولاً',
        fieldErrors: { customerPhone: 'العميل معطّل — فعّله أولاً' },
      }
    }

    const { data, error } = await supabase.rpc('create_booking', {
      p_customer_name: input.customerName.trim(),
      p_customer_phone: normalizedPhone,
      p_customer_email: input.customerEmail?.trim() || null,
      p_service_id: input.serviceId,
      p_preferred_date: preferredDate,
      p_preferred_time: preferredTime,
      p_notes: input.notes?.trim() || null,
      p_idempotency_key: null,
    })

    if (error) {
      console.error('Admin create booking RPC error:', error)
      return { success: false as const, error: 'حدث خطأ أثناء إنشاء الحجز' }
    }

    if (!data) {
      return { success: false as const, error: 'حدث خطأ غير متوقع' }
    }

    const result = data as {
      success: boolean
      booking_id?: string
      error?: string
      message?: string
    }

    if (!result.success) {
      return { success: false as const, error: result.error || 'حدث خطأ' }
    }

    if (result.booking_id) {
      const { data: svc } = await supabase
        .from('services')
        .select('name')
        .eq('id', input.serviceId)
        .maybeSingle()
      if (svc?.name) {
        await supabase
          .from('bookings')
          .update({ service_name_snapshot: svc.name, service_id: input.serviceId })
          .eq('id', result.booking_id)
      }

      const admin = createAdminClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!
      )
      const { data: staffRow } = await admin
        .from('staff')
        .select('full_name')
        .eq('user_id', user.auth_user_id)
        .maybeSingle()
      const creatorName = staffRow?.full_name || user.email || user.name
      await admin
        .from('bookings')
        .update({ created_by: user.auth_user_id, created_by_name: creatorName })
        .eq('id', result.booking_id)

      await admin
        .from('booking_status_history')
        .update({
          changed_by: user.auth_user_id,
          notes: `تم إنشاء الحجز بواسطة ${creatorName}`,
        })
        .eq('booking_id', result.booking_id)
        .is('old_status', null)
        .eq('new_status', 'new')

      const extraIds = (input.serviceIds || []).filter(id => id !== input.serviceId)
      if (extraIds.length > 0) {
        const { data: extraServices } = await admin
          .from('services')
          .select('id, name, base_price')
          .in('id', extraIds)
        if (extraServices && extraServices.length > 0) {
          const items = extraServices.map(svc => ({
            booking_id: result.booking_id,
            service_id: svc.id,
            quantity: 1,
            unit_price: svc.base_price || 0,
            total: svc.base_price || 0,
          }))
          await admin.from('booking_items').insert(items)
        }
      }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'admin_booking_created',
      resourceType: 'bookings',
      resourceId: result.booking_id || '',
      newValues: { customer_name: input.customerName.trim(), service_id: input.serviceId },
    })

    createNotificationsForRole('bookings', 'read', 'new_booking', 'حجز جديد', `تم إنشاء حجز جديد بواسطة الأدمن`, 'bookings', result.booking_id || '').catch(() => {})

    return { success: true as const, bookingId: result.booking_id }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function deleteBooking(id: string, tokenHash: string) {
  const user = await requireAuth()
  if (user.role_name !== 'super_admin') {
    return { success: false as const, error: 'غير مصرح — السوبر أدمن فقط' }
  }

  try {
    const supabase = await createClient()

    const { data: setting } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'booking_delete_secret')
      .maybeSingle()

    if (!setting?.value || tokenHash !== setting.value) {
      return { success: false as const, error: 'رمز الحذف غير صحيح' }
    }

    const rl = await checkRateLimit('bookings:delete')
    if (!rl.ok) return { success: false as const, error: rl.error }

    const { data: existing } = await supabase
      .from('bookings')
      .select('id, status')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return { success: false as const, error: 'الحجز غير موجود' }
    }

    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    await admin.from('booking_status_history').delete().eq('booking_id', id)
    await admin.from('notifications').delete().eq('resource_id', id).eq('resource_type', 'bookings')

    const { error } = await admin.from('bookings').delete().eq('id', id)

    if (error) {
      console.error('Delete booking error:', error)
      return { success: false as const, error: 'تعذر حذف الحجز' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'admin_booking_deleted',
      resourceType: 'bookings',
      resourceId: id,
      oldValues: { status: existing.status },
    })

    return { success: true as const }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function deleteBookings(ids: string[], tokenHash: string) {
  const user = await requireAuth()
  if (user.role_name !== 'super_admin') {
    return { success: false as const, error: 'غير مصرح — السوبر أدمن فقط' }
  }

  const uniqueIds = Array.from(new Set((ids || []).filter((id): id is string => typeof id === 'string' && id.length > 0)))
  if (uniqueIds.length === 0) {
    return { success: false as const, error: 'لم يتم تحديد أي حجز' }
  }

  try {
    const supabase = await createClient()

    const { data: setting } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'booking_delete_secret')
      .maybeSingle()

    if (!setting?.value || tokenHash !== setting.value) {
      return { success: false as const, error: 'رمز الحذف غير صحيح' }
    }

    const rl = await checkRateLimit('bookings:delete')
    if (!rl.ok) return { success: false as const, error: rl.error }

    const { data: existing } = await supabase
      .from('bookings')
      .select('id, status')
      .in('id', uniqueIds)

    const found = existing || []
    if (found.length === 0) {
      return { success: false as const, error: 'الحجوزات المحددة غير موجودة' }
    }

    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    const foundIds = found.map((b) => b.id)
    await admin.from('booking_status_history').delete().in('booking_id', foundIds)
    await admin.from('notifications').delete().in('resource_id', foundIds).eq('resource_type', 'bookings')

    const { error } = await admin.from('bookings').delete().in('id', foundIds)
    if (error) {
      console.error('Bulk delete bookings error:', error)
      return { success: false as const, error: 'تعذر حذف الحجوزات المحددة' }
    }

    await Promise.all(found.map((b) => logAudit({
      userId: user.auth_user_id,
      action: 'admin_booking_deleted',
      resourceType: 'bookings',
      resourceId: b.id,
      oldValues: { status: b.status, bulk: true, bulk_count: found.length },
    })))

    return { success: true as const, deleted: found.length }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function getDeleteTokenHash() {
  const user = await requireAuth()
  if (user.role_name !== 'super_admin') {
    return { success: false as const, error: 'غير مصرح' }
  }
  try {
    const supabase = await createClient()
    const { data } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'booking_delete_secret')
      .maybeSingle()
    return { success: true as const, hash: data?.value || null }
  } catch {
    return { success: false as const, error: 'حدث خطأ' }
  }
}

export async function setDeleteToken(currentTokenHash: string, newTokenHash: string) {
  const user = await requireAuth()
  if (user.role_name !== 'super_admin') {
    return { success: false as const, error: 'غير مصرح' }
  }
  if (!currentTokenHash || currentTokenHash.length < 8) {
    return { success: false as const, error: 'يرجى إدخال الرمز الحالي' }
  }
  if (!newTokenHash || newTokenHash.length < 8) {
    return { success: false as const, error: 'الرمز الجديد غير صالح' }
  }
  if (currentTokenHash === newTokenHash) {
    return { success: false as const, error: 'الرمز الجديد مطابق للقديم' }
  }
  try {
    const supabase = await createClient()

    const { data: setting } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'booking_delete_secret')
      .maybeSingle()

    if (!setting?.value || currentTokenHash !== setting.value) {
      return { success: false as const, error: 'الرمز الحالي غير صحيح' }
    }

    const { error } = await supabase
      .from('system_settings')
      .upsert({ key: 'booking_delete_secret', value: newTokenHash, updated_at: new Date().toISOString(), updated_by: user.auth_user_id })
    if (error) {
      return { success: false as const, error: 'تعذر حفظ الرمز' }
    }
    await logAudit({
      userId: user.auth_user_id,
      action: 'admin_delete_token_changed',
      resourceType: 'system_settings',
      resourceId: 'booking_delete_secret',
    })
    return { success: true as const }
  } catch {
    return { success: false as const, error: 'حدث خطأ' }
  }
}

export type CheckInventoryResult =
  | { success: true }
  | { success: false; error: string; inventoryShortage?: true }

/**
 * Stock check that runs the moment the admin presses «متابعة» in the vehicle
 * completion popup — before the payment tab is opened.
 *
 * The vehicle is linked first because the required quantities depend on its
 * size. The reservation created by the check is released immediately after a
 * successful check, so a booking that has not entered service yet never holds
 * stock; the real transition reserves again.
 */
export async function checkBookingInventory(
  id: string,
  vehicleInput?: VehicleCompletionInput,
): Promise<CheckInventoryResult> {
  const user = await requireAuth()
  if (!user.permissions.includes('bookings:update')) {
    return { success: false, error: 'غير مصرح' }
  }

  const rl = await checkRateLimit('bookings:update')
  if (!rl.ok) return { success: false, error: rl.error || 'محاولات كثيرة — حاول لاحقًا' }

  try {
    const supabase = await createClient()

    const { data: existing } = await supabase
      .from('bookings')
      .select('id, status, customer_id, vehicle_id')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return { success: false, error: 'الحجز غير موجود' }
    }

    const admin = getAdminClient()
    const previousVehicleId = (existing.vehicle_id as string | null) || null
    let targetVehicleId = previousVehicleId
    let registeredVehicleId: string | null = null

    // ── Resolve the vehicle (same rules as the real transition) ───────
    if (vehicleInput) {
      const serial = (vehicleInput.vin || '').trim()
      const make = (vehicleInput.make || '').trim()
      const model = (vehicleInput.model || '').trim()

      if (!serial || !make || !model) {
        return { success: false, error: 'أكمل بيانات السيارة: الرقم التسلسلي والشركة الصانعة ونوع السيارة مطلوبة' }
      }
      if (!/^[0-9]+$/.test(serial)) {
        return { success: false, error: 'الرقم التسلسلي يقبل أرقاماً فقط' }
      }

      const match = await findVehicleBySerial(serial)

      if (match) {
        targetVehicleId = match.id
      } else {
        const { data: created, error: createError } = await admin
          .from('vehicles')
          .insert({
            customer_id: existing.customer_id,
            make,
            model,
            size: vehicleInput.size || 'medium',
            year: vehicleInput.year ?? null,
            color: vehicleInput.color?.trim() || null,
            plate_number: vehicleInput.plate_number?.trim() || null,
            vin: serial,
            status: 'tentative',
            is_active: true,
          })
          .select('id')
          .single()

        if (createError || !created) {
          if (createError?.code === '23505') {
            return { success: false, error: 'هذا الرقم التسلسلي مسجّل لسيارة أخرى' }
          }
          return { success: false, error: 'تعذر تسجيل السيارة' }
        }

        registeredVehicleId = created.id
        targetVehicleId = created.id
      }
    } else if (!targetVehicleId) {
      return { success: false, error: 'أكمل بيانات السيارة أولًا (الرقم التسلسلي إلزامي) قبل بدء التنفيذ' }
    }

    const rollback = async () => {
      if (targetVehicleId !== previousVehicleId) {
        try {
          await supabase.from('bookings').update({ vehicle_id: previousVehicleId }).eq('id', id)
        } catch { /* best effort */ }
      }
      if (registeredVehicleId) {
        try { await admin.from('vehicles').delete().eq('id', registeredVehicleId) } catch { /* best effort */ }
      }
    }

    // Required quantities read the size from the linked vehicle.
    if (targetVehicleId !== previousVehicleId) {
      const { error: linkError } = await supabase
        .from('bookings')
        .update({ vehicle_id: targetVehicleId })
        .eq('id', id)
        .eq('status', existing.status)

      if (linkError) {
        await rollback()
        return { success: false, error: 'تعذر ربط السيارة بالحجز' }
      }
    }

    const { data: inventoryResult, error: inventoryError } = await supabase.rpc(
      'reserve_booking_materials',
      { p_booking_id: id },
    )

    if (inventoryError || !inventoryResult?.success) {
      await rollback()
      return {
        success: false,
        error: formatInventoryShortage(inventoryResult, inventoryError),
        inventoryShortage: true,
      }
    }

    // Check only — hand the reservation straight back so a booking that has
    // not entered service yet does not hold stock.
    try { await supabase.rpc('release_booking_materials', { p_booking_id: id }) } catch { /* best effort */ }

    // Success: keep the vehicle link so the size stays known for the payment
    // step that follows, and for any later retry.
    return { success: true }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}
