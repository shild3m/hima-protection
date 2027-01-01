'use server'

import { z } from 'zod'
import { createClient } from '@/utils/supabase/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { requireAuth } from '@/lib/auth'
import { availableBookingStatuses, LIVE_INVOICE_STATUSES, pickLiveInvoice } from '@/lib/booking-flow'
import { checkRateLimit } from '@/lib/rate-limit'
import { logAudit } from '@/lib/audit'
import { ensureBookingCustomerBranch } from '@/lib/booking-branch'
import { removeWorkshopMarker } from '@/lib/workshop'
import { isArabicText, isArabicTextOrNull, ARABIC_ONLY_ERROR } from '@/lib/arabic-text'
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
const NO_BRANCH = '00000000-0000-0000-0000-000000000000'

/** Super admins see every branch; everyone else is scoped to their own branch. */
function bookingBranchId(user: { role_name: string; branch_id: string | null }): string | null {
  return user.role_name === 'super_admin' ? null : (user.branch_id ?? NO_BRANCH)
}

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
      .map(item => `${item.name || 'مادة'}، مطلوب ${item.required ?? 0}، متاح ${item.available ?? 0}`)
      .join('، ')
    return `المخزون غير كافٍ: ${details}`
  }

  const raw = result?.error || rpcError?.message || ''
  const match = raw.match(/INSUFFICIENT_STOCK\|([^|]+)\|([0-9.]+)\|([0-9.]+)/i)
  if (match) {
    return `المخزون غير كافٍ: ${match[1].trim()}، مطلوب ${match[2]}، متاح ${match[3]}`
  }
  return raw.includes('INSUFFICIENT_STOCK')
    ? 'المخزون غير كافٍ للمواد المطلوبة'
    : raw || 'تعذر التحقق من المخزون'
}

const StatusSchema = z.enum([
  'new', 'contacted', 'in_progress', 'completed', 'cancelled',
])

export interface BookingReferralInfo {
  id: string
  referral_code: string
  status: string
  dealer_name: string | null
  vin: string | null
  size: 'small' | 'medium' | 'large' | null
  car_make: string | null
  car_model: string | null
  car_year: number | null
  car_color: string | null
  plate_number: string | null
}

/** Referral staging data attached to a booking, so every booking lives in one list. */
async function getReferralInfoMap(
  admin: any,
  referralIds: string[],
): Promise<Record<string, BookingReferralInfo>> {
  const ids = [...new Set(referralIds.filter(Boolean))]
  if (ids.length === 0) return {}

  const selectFull = 'id, referral_code, status, vin, size, car_make, car_model, car_year, car_color, plate_number, dealer_id'
  let refs: any[] | null = (await admin.from('referrals').select(selectFull).in('id', ids)).data
  // Migration 060/059 not applied yet: retry without the newer columns.
  if (!refs) {
    refs = (await admin
      .from('referrals')
      .select('id, referral_code, status, vin, size, car_make, car_model, car_year, car_color, dealer_id')
      .in('id', ids)).data
  }
  if (!refs) {
    refs = (await admin
      .from('referrals')
      .select('id, referral_code, status, car_make, car_model, car_year, car_color, dealer_id')
      .in('id', ids)).data
  }
  if (!refs || refs.length === 0) return {}

  const dealerIds = [...new Set(refs.map((r: any) => r.dealer_id).filter(Boolean))] as string[]
  const { data: dealers }: { data: any[] | null } = dealerIds.length
    ? await admin.from('dealers').select('id, business_name').in('id', dealerIds)
    : { data: [] }
  const dealerNames: Record<string, string> = {}
  for (const d of dealers || []) dealerNames[d.id] = d.business_name

  const map: Record<string, BookingReferralInfo> = {}
  for (const r of refs) {
    map[r.id] = {
      id: r.id,
      referral_code: r.referral_code,
      status: r.status,
      dealer_name: r.dealer_id ? dealerNames[r.dealer_id] || null : null,
      vin: r.vin ?? null,
      size: r.size ?? null,
      car_make: r.car_make ?? null,
      car_model: r.car_model ?? null,
      car_year: r.car_year ?? null,
      car_color: r.car_color ?? null,
      plate_number: r.plate_number ?? null,
    }
  }
  return map
}

export async function getBookings(
  search?: string,
  status?: string,
  page?: number,
  pageSize?: number,
  referralsOnly?: boolean,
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
    const branchId = bookingBranchId(user)

  const buildQuery = (inner: 'customer' | 'vehicle' | null = null, referralIds?: string[]) => {
      const customerRel = inner === 'customer' ? 'customers!inner' : 'customers'
      const vehicleRel = inner === 'vehicle' ? 'vehicles!inner' : 'vehicles'

      let query = supabase
        .from('bookings')
        .select(`
          *,
          customer:${customerRel}(id, full_name, phone),
          vehicle:${vehicleRel}(id, make, model, year, plate_number, vin, size, is_active, branch_id, customer_id),
          service:services(id, name, base_price),
          booking_items:booking_items(id, service_id, quantity, unit_price, total, service:services(name)),
          invoices(id, invoice_number, status, total, paid_amount, created_at),
          booking_status_history(created_at, new_status)
        `, { count: 'exact' })
        .order('created_at', { ascending: false })

      if (branchId) {
        query = query.eq('branch_id', branchId)
      }
      if (status && status !== 'all') {
        query = query.eq('status', status)
      }
      if (referralsOnly) {
        query = query.not('referral_id', 'is', null)
      }
      if (referralIds) {
        query = referralIds.length > 0
          ? query.in('referral_id', referralIds)
          : query.eq('id', '00000000-0000-0000-0000-000000000000')
      }

      return query
    }

    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    /**
     * PostgREST rejects `or=(customer.full_name,vehicle.make)` (PGRST100), so the
     * search runs as parallel branches over the embedded resources plus a
     * referral-code/dealer-name branch, then merged/deduped here.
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

      // Resolve matching referrals (code/customer name/dealer business name).
      const { data: dealerMatches } = await admin
        .from('dealers')
        .select('id')
        .ilike('business_name', `%${sanitized}%`)
      const dealerIds = (dealerMatches || []).map(d => d.id)
      const referralOr = [
        `referral_code.ilike.%${sanitized}%`,
        `customer_name.ilike.%${sanitized}%`,
        ...(dealerIds.length ? [`dealer_id.in.(${dealerIds.join(',')})`] : []),
      ].join(',')
      const { data: referralMatches } = await admin
        .from('referrals')
        .select('id')
        .or(referralOr)
      const matchingReferralIds = (referralMatches || []).map(r => r.id)

      const [byCustomer, byVehicle, byReferral] = await Promise.all([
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
        buildQuery(null, matchingReferralIds).range(0, to),
      ])

      const error = byCustomer.error || byVehicle.error || byReferral.error
      if (error) return { data: null, error, count: null }

      const seen = new Set<string>()
      const merged = [
        ...((byCustomer.data || []) as any[]),
        ...((byVehicle.data || []) as any[]),
        ...((byReferral.data || []) as any[]),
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
        // Upper bound: a row matching multiple branches is counted more than once.
        count: (byCustomer.count || 0) + (byVehicle.count || 0) + (byReferral.count || 0),
      }
    }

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
    const referralMap = await getReferralInfoMap(
      admin,
      rows.map(r => r.referral_id).filter(Boolean),
    )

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
        referral: booking.referral_id ? referralMap[booking.referral_id] || null : null,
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
    let detailQuery = supabase
      .from('bookings')
      .select(`
        *,
        customer:customers(id, full_name, phone, email),
        vehicle:vehicles(id, make, model, year, color, plate_number, vin, size, is_active, branch_id, customer_id),
        service:services(id, name, base_price, duration_minutes),
        booking_items(*, service:services(id, name, base_price))
      `)
      .eq('id', id)
    const branchId = bookingBranchId(user)
    if (branchId) {
      detailQuery = detailQuery.eq('branch_id', branchId)
    }
    const { data, error } = await detailQuery.single()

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

    const { data: linkedInvoices, error: linkedInvoicesError } = await supabase
      .from('invoices')
      .select('id, invoice_number, status, total, paid_amount, created_at')
      .eq('booking_id', id)
      .order('created_at', { ascending: false })

    if (linkedInvoicesError) {
      return { success: false as const, error: 'تعذر تحميل فاتورة الحجز' }
    }

    const linkedInvoice = pickLiveInvoice(linkedInvoices as Array<{
      id: string
      invoice_number: string
      status: string
      total: number
      paid_amount: number
      created_at?: string | null
    }> | null)

    let referral: BookingReferralInfo | null = null
    if (data.referral_id) {
      const admin = createAdminClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
      )
      const map = await getReferralInfoMap(admin, [data.referral_id])
      referral = map[data.referral_id] || null
    }

    return { success: true as const, data: { ...data, status_history: enrichedHistory, created_by_name: data.created_by ? staffNames[data.created_by] || null : null, linked_invoice: linkedInvoice || null, referral } }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

/**
 * Converts a partner referral into a regular booking inside the same bookings
 * list, tagged with referral_id + source='referral'.
 * Vehicle identity stays in public.vehicles: if the submitted serial already
 * exists we link the existing car; otherwise the vehicle is registered once
 * when the booking enters service (in_progress) using the referral's VIN/size.
 */
export async function createBookingFromReferral(input: {
  referralId: string
  serviceId: string
  preferredDate?: string
  preferredTime?: string
  notes?: string
}): Promise<{ success: true; booking_id: string } | { success: false; error: string }> {
  const user = await requireAuth()
  if (!user.permissions.includes('bookings:create')) {
    return { success: false, error: 'غير مصرح' }
  }

  const rl = await checkRateLimit('bookings:create')
  if (!rl.ok) return { success: false, error: rl.error || 'محاولات كثيرة، حاول لاحقًا' }

  const admin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )

  const selectFull = 'id, referral_code, dealer_id, customer_name, customer_phone, vin, size, car_make, car_model, car_year, car_color, status, is_active, branch_id'
  let { data: referral } = await admin
    .from('referrals')
    .select(selectFull)
    .eq('id', input.referralId)
    .maybeSingle()
  if (!referral) {
    const retry = await admin
      .from('referrals')
      .select('id, referral_code, dealer_id, customer_name, customer_phone, status, is_active, branch_id')
      .eq('id', input.referralId)
      .maybeSingle()
    referral = retry.data as typeof referral
  }

  const userBranchId = bookingBranchId(user)
  const referralBranchId = (referral as { branch_id?: string | null })?.branch_id || null
  const targetBranchId = referralBranchId || userBranchId || null
  if (userBranchId && referralBranchId && referralBranchId !== userBranchId) {
    return { success: false, error: 'لا تملك صلاحية إنشاء حجز من إحالة تابعة لفرع آخر' }
  }

  if (!referral) return { success: false, error: 'الإحالة غير موجودة' }
  if (!referral.is_active || ['cancelled', 'expired'].includes(referral.status)) {
    return { success: false, error: 'لا يمكن تحويل إحالة ملغاة أو منتهية' }
  }

  const { data: service } = await admin
    .from('services')
    .select('id, name')
    .eq('id', input.serviceId)
    .eq('is_active', true)
    .maybeSingle()
  if (!service) return { success: false, error: 'الخدمة غير موجودة أو غير متاحة' }

  const { data: existingBooking } = await admin
    .from('bookings')
    .select('id')
    .eq('referral_id', referral.id)
    .maybeSingle()
  if (existingBooking) {
    return { success: false, error: 'هذه الإحالة محوّلة إلى حجز بالفعل' }
  }

  const phone = String(referral.customer_phone || '').replace(/[^0-9]/g, '')
  let customerQuery = admin
    .from('customers')
    .select('id')
    .eq('phone', phone)
  if (targetBranchId) customerQuery = customerQuery.eq('branch_id', targetBranchId)
  let { data: customer } = await customerQuery.maybeSingle()

  if (!customer) {
    const { data: createdCustomer, error: customerError } = await admin
      .from('customers')
      .insert({
        full_name: referral.customer_name,
        phone,
        source: 'referral',
        referred_by_dealer_id: referral.dealer_id,
        branch_id: targetBranchId,
      })
      .select('id')
      .single()
    if (customerError || !createdCustomer) {
      console.error('Create customer from referral error:', customerError)
      return { success: false, error: 'تعذر إنشاء ملف العميل' }
    }
    customer = createdCustomer
  }

  // Look up the serial only — never create a duplicate vehicle here.
  let linkedVehicleId: string | null = null
  const vin = (referral as { vin?: string | null }).vin?.trim() || ''
  if (vin) {
    try {
      const { data: found } = await admin.rpc('vehicles_by_serial_in_branch', { p_serial: vin, p_branch_id: targetBranchId })
      const row = Array.isArray(found) ? found[0] : found
      if (row?.id) linkedVehicleId = row.id
    } catch {
      // Helper not deployed yet — skip linking; in_progress handles the serial check.
    }
  }

  const supabase = await createClient()
  const { data: booking, error: bookingError } = await supabase
    .from('bookings')
    .insert({
      customer_id: customer.id,
      vehicle_id: linkedVehicleId,
      service_id: service.id,
      status: 'new',
      referral_id: referral.id,
      source: 'referral',
      preferred_date: input.preferredDate || null,
      preferred_time: input.preferredTime || null,
      customer_notes: input.notes?.trim() || null,
      created_by: user.auth_user_id,
      ...(referralBranchId || userBranchId ? { branch_id: referralBranchId || userBranchId } : {}),
    })
    .select('id')
    .single()

  if (bookingError || !booking) {
    console.error('Create booking from referral error:', bookingError)
    return { success: false, error: 'تعذر إنشاء الحجز من الإحالة' }
  }

  await admin.from('booking_status_history').insert({
    booking_id: booking.id,
    old_status: null,
    new_status: 'new',
    notes: `تم إنشاء الحجز من الإحالة ${referral.referral_code}`,
  })
  await ensureBookingCustomerBranch(admin, booking.id, targetBranchId)

  if (linkedVehicleId) {
    const { data: finalBooking } = await admin
      .from('bookings')
      .select('customer_id, vehicle_id, branch_id')
      .eq('id', booking.id)
      .single()
    if (finalBooking?.vehicle_id && finalBooking.customer_id) {
      await ensureVehicleBeneficiary(
        admin,
        finalBooking.vehicle_id,
        finalBooking.customer_id,
        finalBooking.branch_id,
        user.auth_user_id,
      )
    }
  }

  await admin
    .from('referrals')
    .update({
      customer_id: customer.id,
      ...(linkedVehicleId ? { vehicle_id: linkedVehicleId } : {}),
    })
    .eq('id', referral.id)

  logAudit({
    userId: user.auth_user_id,
    action: 'booking_created_from_referral',
    resourceType: 'bookings',
    resourceId: booking.id,
    newValues: { referral_id: referral.id, referral_code: referral.referral_code, service_id: service.id },
  }).catch(() => {})

  return { success: true, booking_id: booking.id }
}

/** Keep the partner referral (and its commission) in sync with its booking. */
async function syncReferralFromBooking(
  booking: Record<string, unknown>,
  newStatus: string,
  vehicleId: string | null,
): Promise<void> {
  const referralId = booking.referral_id as string | null
  if (!referralId) return
  const map: Record<string, string> = {
    new: 'created',
    contacted: 'contacted',
    in_progress: 'redeemed',
    completed: 'completed',
    cancelled: 'cancelled',
  }
  const referralStatus = map[newStatus]
  if (!referralStatus) return

  const admin = getAdminClient()
  const now = new Date().toISOString()
  const patch: Record<string, unknown> = { status: referralStatus, updated_at: now }
  if (booking.customer_id) patch.customer_id = booking.customer_id
  if (vehicleId) patch.vehicle_id = vehicleId
  if (newStatus === 'in_progress') patch.redeemed_at = now
  if (newStatus === 'completed') patch.completed_at = now

  await admin.from('referrals').update(patch).eq('id', referralId)
  if (newStatus === 'completed') {
    // Idempotent RPC: creates the commission only once per referral.
    try {
      await admin.rpc('create_commission_from_rule', { p_referral_id: referralId })
    } catch (e) {
      console.error('Commission from referral booking error:', e)
    }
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

function validateVehicleCompletionInput(input: VehicleCompletionInput): string | null {
  const serial = (input.vin || '').trim()
  const make = (input.make || '').trim()
  const model = (input.model || '').trim()
  if (!serial || !make || !model) {
    return 'أكمل بيانات السيارة: الرقم التسلسلي والشركة الصانعة ونوع السيارة مطلوبة'
  }
  if (!/^[0-9]+$/.test(serial)) return 'الرقم التسلسلي يقبل أرقاماً فقط'
  if (!isArabicText(make) || !isArabicText(model) || !isArabicTextOrNull(input.color)) {
    return ARABIC_ONLY_ERROR
  }
  return null
}

const getAdminClient = () => createAdminClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

type VehicleSerialMatch = {
  id: string
  plate_number: string | null
  customer_id: string | null
  branch_id: string | null
  is_active: boolean
  make: string
  model: string
  size: string | null
  vin: string
}

/** Finds the vehicle that owns this serial inside the booking branch. */
async function findVehicleBySerial(serial: string, branchId: string | null): Promise<VehicleSerialMatch | null> {
  const admin = getAdminClient()
  try {
    const { data, error } = await admin.rpc('vehicles_by_serial_in_branch', {
      p_serial: serial,
      p_branch_id: branchId,
    })
    if (error) throw error
    const row = Array.isArray(data) ? data[0] : data
    if (row) return row as VehicleSerialMatch
    return null
  } catch {
    let query = admin.from('vehicles').select('id, vin, plate_number, customer_id, branch_id, is_active, make, model, size').limit(1000)
    if (branchId) query = query.eq('branch_id', branchId)
    const { data } = await query
    const target = serial.trim().replace(/[\s-]/g, '').toLowerCase()
    const row = (data || []).find(
      (v) => String(v.vin || '').trim().replace(/[\s-]/g, '').toLowerCase() === target,
    )
    return (row as VehicleSerialMatch) || null
  }
}

/** Adds a service beneficiary without changing the vehicle's original customer. */
async function ensureVehicleBeneficiary(
  admin: ReturnType<typeof getAdminClient>,
  vehicleId: string,
  customerId: string,
  branchId: string | null,
  createdBy: string | null,
): Promise<void> {
  try {
    const { data, error } = await admin.rpc('ensure_vehicle_beneficiary', {
      p_vehicle_id: vehicleId,
      p_customer_id: customerId,
      p_branch_id: branchId,
      p_created_by: createdBy,
    })
    if (error || !data?.success) {
      console.error('Ensure vehicle beneficiary error:', error || data)
    }
  } catch (error) {
    console.error('Ensure vehicle beneficiary exception:', error)
  }
}

export async function updateBookingStatus(
  id: string,
  newStatus: string,
  notes?: string,
  warrantyInput?: { years?: number; noWarranty?: boolean },
  paymentInput?: { method: string; type: 'full' | 'deposit' | 'remaining'; amount?: number; invoiceId?: string },
  vehicleInput?: VehicleCompletionInput,
): Promise<UpdateBookingStatusResult> {
  const user = await requireAuth()
  if (!user.permissions.includes('bookings:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const rl = await checkRateLimit('bookings:update')
  if (!rl.ok) return { success: false as const, error: rl.error || 'محاولات كثيرة، حاول لاحقًا' }

  const statusResult = StatusSchema.safeParse(newStatus)
  if (!statusResult.success) {
    return { success: false as const, error: 'حالة الحجز غير صحيحة' }
  }

  try {
    const supabase = await createClient()
    const branchId = bookingBranchId(user)
    await ensureBookingCustomerBranch(getAdminClient(), id, branchId)

    let existingQuery = supabase
      .from('bookings')
      .select('id, status, customer_id, vehicle_id, branch_id, warranty_start_date, warranty_end_date, admin_notes, vehicle:vehicles(id, vin, make, model, size, year, color, plate_number, status, is_active, branch_id, customer_id)')
      .eq('id', id)
    if (branchId) existingQuery = existingQuery.eq('branch_id', branchId)
    const { data: existing } = await existingQuery.maybeSingle()

    if (!existing) {
      return { success: false as const, error: 'الحجز غير موجود' }
    }

    // Any status may change to any other status (the same rule the admin
    // dropdown shows), so everyday corrections are not blocked mid-flow.
    const allowed = availableBookingStatuses(
      existing.status,
      user.role_name === 'super_admin',
    )

    if (existing.status === 'completed') {
      return {
        success: false as const,
        error: 'لا يمكن تغيير حالة حجز مكتمل إلى حالة أخرى',
      }
    }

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
    const existingVehicle = Array.isArray((existing as any).vehicle)
      ? (existing as any).vehicle[0]
      : (existing as any).vehicle
    const effectiveBranchId = branchId || (existing.branch_id as string | null) || existingVehicle?.branch_id || null

    const findBySerial = findVehicleBySerial

    // Reserving materials happens before this block, so any early return here
    // must give the reservation back (same rule as the failed status update).
    const releaseOwnReservation = async () => {
      if (!reservedForTransition) return
      if (existing.status === 'in_progress' || existing.status === 'completed') return
      try { await supabase.rpc('release_booking_materials', { p_booking_id: id }) } catch { /* best effort */ }
    }

    const entersService = newStatus === 'in_progress' || newStatus === 'completed'
    let needsVehicleRegistration = newStatus === 'in_progress'
      || (newStatus === 'completed' && existing.status !== 'in_progress')

    if (newStatus === 'completed' && paymentInput?.method && paymentInput.type === 'deposit') {
      return { success: false as const, error: 'يجب إكمال سداد الفاتورة قبل تحويل الحجز إلى مكتمل' }
    }

    if (paymentInput?.type === 'remaining' && !entersService) {
      return { success: false as const, error: 'دفع المبلغ المتبقي متاح عند التنفيذ أو الإكمال فقط' }
    }

    let autoRepairVehicleLink = false
    const linkedVehicleBranchMismatch = entersService
      && !!targetVehicleId
      && !!effectiveBranchId
      && !!existingVehicle?.branch_id
      && existingVehicle.branch_id !== effectiveBranchId

    if (linkedVehicleBranchMismatch) {
      const admin = getAdmin()
      const serial = String(vehicleInput?.vin || existingVehicle?.vin || '').trim()
      if (!serial) {
        await releaseOwnReservation()
        return { success: false as const, error: 'الرقم التسلسلي للسيارة مطلوب' }
      }

      let currentBranchVehicle = await findBySerial(serial, effectiveBranchId)
      if (currentBranchVehicle && currentBranchVehicle.branch_id !== effectiveBranchId) {
        currentBranchVehicle = null
      }

      if (currentBranchVehicle) {
        if (!currentBranchVehicle.is_active) {
          await releaseOwnReservation()
          return { success: false as const, error: 'السيارة موجودة لكنها غير مفعّلة' }
        }
        targetVehicleId = currentBranchVehicle.id
      } else {
        const vehicleData = {
          customer_id: existing.customer_id,
          branch_id: effectiveBranchId,
          make: String(vehicleInput?.make || existingVehicle?.make || '').trim(),
          model: String(vehicleInput?.model || existingVehicle?.model || '').trim(),
          size: vehicleInput?.size || existingVehicle?.size || 'medium',
          year: vehicleInput?.year ?? existingVehicle?.year ?? null,
          color: vehicleInput ? vehicleInput.color?.trim() || null : existingVehicle?.color || null,
          plate_number: vehicleInput ? vehicleInput.plate_number?.trim() || null : existingVehicle?.plate_number || null,
          vin: serial,
          status: existingVehicle?.status || 'confirmed',
          is_active: true,
        }
        const { data: created, error: createError } = await admin
          .from('vehicles')
          .insert(vehicleData)
          .select('id')
          .single()

        if (createError?.code === '23505') {
          currentBranchVehicle = await findBySerial(serial, effectiveBranchId)
          const duplicateMatch = currentBranchVehicle
          if (duplicateMatch && effectiveBranchId && duplicateMatch.branch_id === effectiveBranchId && duplicateMatch.is_active) {
            targetVehicleId = duplicateMatch.id
          } else {
            await releaseOwnReservation()
            return { success: false as const, error: 'هذا الرقم التسلسلي مسجّل لسيارة أخرى' }
          }
        } else if (createError || !created) {
          console.error('Create branch vehicle copy for booking error:', createError)
          await releaseOwnReservation()
          return { success: false as const, error: 'تعذر إنشاء سجل السيارة في الفرع الحالي' }
        } else {
          registeredVehicleId = created.id
          targetVehicleId = created.id
        }
      }

      autoRepairVehicleLink = true
      needsVehicleRegistration = false
    }

    if (needsVehicleRegistration) {
      if (vehicleInput) {
        const validationError = validateVehicleCompletionInput(vehicleInput)
        if (validationError) {
          await releaseOwnReservation()
          return { success: false as const, error: validationError }
        }

        const serial = (vehicleInput.vin || '').trim()
        const make = (vehicleInput.make || '').trim()
        const model = (vehicleInput.model || '').trim()
        const vehiclePatch = {
          make,
          model,
          size: vehicleInput.size || 'medium',
          year: vehicleInput.year ?? null,
          color: vehicleInput.color?.trim() || null,
          plate_number: vehicleInput.plate_number?.trim() || null,
          updated_at: new Date().toISOString(),
        }
        const match = await findBySerial(serial, effectiveBranchId)
        const admin = getAdmin()

        if (match) {
          if (!match.is_active) {
            await releaseOwnReservation()
            return { success: false as const, error: 'السيارة موجودة لكنها غير مفعّلة' }
          }
          if (effectiveBranchId && match.branch_id && match.branch_id !== effectiveBranchId) {
            await releaseOwnReservation()
            return { success: false as const, error: 'هذا الرقم التسلسلي مسجّل في فرع آخر' }
          }

          // Reuse the existing vehicle and add this booking customer as a
          // beneficiary. Its original customer is never changed.
          targetVehicleId = match.id
          const { error: updateError } = await admin
            .from('vehicles')
            .update({ ...vehiclePatch, vin: serial })
            .eq('id', match.id)
          if (updateError) {
            await releaseOwnReservation()
            return { success: false as const, error: 'تعذر تحديث بيانات السيارة' }
          }
        } else if (existing.vehicle_id) {
          if (!existingVehicle || existingVehicle.is_active !== true) {
            await releaseOwnReservation()
            return { success: false as const, error: 'السيارة غير موجودة أو غير مفعّلة' }
          }
          if (effectiveBranchId && existingVehicle.branch_id && existingVehicle.branch_id !== effectiveBranchId) {
            await releaseOwnReservation()
            return { success: false as const, error: 'السيارة مسجلة في فرع آخر' }
          }

          // Keep the linked vehicle and fill its missing/corrected serial.
          const { error: updateError } = await admin
            .from('vehicles')
            .update({ ...vehiclePatch, vin: serial })
            .eq('id', existing.vehicle_id)
          if (updateError) {
            await releaseOwnReservation()
            return {
              success: false as const,
              error: updateError.code === '23505' ? 'هذا الرقم التسلسلي مسجّل لسيارة أخرى' : 'تعذر تحديث بيانات السيارة',
            }
          }
          targetVehicleId = existing.vehicle_id
        } else {
          const { data: created, error: createError } = await admin
            .from('vehicles')
            .insert({
              customer_id: existing.customer_id,
              branch_id: effectiveBranchId,
              ...vehiclePatch,
              vin: serial,
              status: 'tentative',
              is_active: true,
            })
            .select('id')
            .single()

          if (createError || !created) {
            console.error('Register vehicle for booking error:', createError)
            await releaseOwnReservation()
            return {
              success: false as const,
              error: createError?.code === '23505' ? 'هذا الرقم التسلسلي مسجّل لسيارة أخرى' : 'تعذر تسجيل السيارة',
            }
          }

          registeredVehicleId = created.id
          targetVehicleId = created.id
        }
      } else {
        const existingVehicle = Array.isArray((existing as any).vehicle)
          ? (existing as any).vehicle[0]
          : (existing as any).vehicle
        if (
          !targetVehicleId
          || !String(existingVehicle?.vin || '').trim()
          || !String(existingVehicle?.make || '').trim()
          || !String(existingVehicle?.model || '').trim()
        ) {
          await releaseOwnReservation()
          return {
            success: false as const,
            error: 'أكمل بيانات السيارة أولًا (الرقم التسلسلي إلزامي) قبل متابعة الحجز',
          }
        }
      }
    }

    if (entersService && targetVehicleId && existing.customer_id) {
      await ensureVehicleBeneficiary(
        getAdmin(),
        targetVehicleId,
        existing.customer_id,
        effectiveBranchId || existingVehicle?.branch_id || null,
        user.auth_user_id,
      )
    }

    // Link the vehicle before reserving materials: required quantities depend
    // on the vehicle's size. The actual registration/link happens only here,
    // after the user has confirmed the final status.
    const linkedVehicleForTransition =
      (needsVehicleRegistration || autoRepairVehicleLink) && !!targetVehicleId && targetVehicleId !== existing.vehicle_id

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

    // Reserve service materials only before entering service or when completing
    // a booking that never entered in_progress. A car already in service keeps
    // its existing reservation and is not checked again at completion.
    if (newStatus === 'in_progress' || (newStatus === 'completed' && existing.status !== 'in_progress')) {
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

    // Rolling back to "new"/"contacted" keeps the car registered: its data is
    // already saved in `vehicles`, so the next «متابعة» does not ask for it
    // again, and nothing about the stock changes.

    if (entersService && warrantyInput) {
      if (warrantyInput.years && warrantyInput.years >= 1 && warrantyInput.years <= 10) {
        const keepSavedStart = (existing.status === 'in_progress' || existing.status === 'completed')
          && !!existing.warranty_start_date
        const start = keepSavedStart && existing.warranty_start_date
          ? String(existing.warranty_start_date)
          : todayIso()
        updatePayload.warranty_start_date = start
        updatePayload.warranty_end_date = addYears(start, warrantyInput.years)
      } else if (warrantyInput.noWarranty) {
        updatePayload.warranty_start_date = null
        updatePayload.warranty_end_date = null
      }
    }

    // Leaving service/completion reopens or cancels the job. A completed
    // booking reopened to in_progress also drops its old warranty unless the
    // caller explicitly supplies a replacement.
    if (
      (!entersService && (existing.status === 'in_progress' || existing.status === 'completed'))
      || (existing.status === 'completed' && newStatus === 'in_progress' && !warrantyInput)
    ) {
      updatePayload.warranty_start_date = null
      updatePayload.warranty_end_date = null
    }

    // Moving back to «جديد» from any allowed status fully resets the
    // appointment immediately. Cancellation clears it as well.
    if (newStatus === 'new' || newStatus === 'cancelled') {
      updatePayload.preferred_date = null
      updatePayload.preferred_time = null
      const currentNotes = (existing as { admin_notes?: string | null }).admin_notes
      if (currentNotes) {
        updatePayload.admin_notes = removeWorkshopMarker(currentNotes) || null
      }
    }

    // Only release the reservation on rollback when this transition created it.
    // A booking that was already in service keeps its valid reservation if the
    // update fails (for example, a shortage while completing).
    const rollbackReservation = reservedForTransition
      && existing.status !== 'in_progress'
      && existing.status !== 'completed'

    if (newStatus === 'completed' && !paymentInput?.method) {
      const admin = getAdmin()
      const { data: liveInvoice } = await admin
        .from('invoices')
        .select('id, total, paid_amount, status')
        .eq('booking_id', id)
        .in('status', LIVE_INVOICE_STATUSES)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (liveInvoice && Number(liveInvoice.paid_amount) < Number(liveInvoice.total)) {
        return { success: false as const, error: 'لا يمكن إكمال الحجز قبل اكتمال سداد الفاتورة' }
      }
    }

    // A remaining balance is recorded before the status changes, so the
    // completion trigger never consumes materials against an unpaid invoice.
    let recordedRemainingPayment: {
      invoiceId: string
      paymentId: string
      previousStatus: string
      previousPaid: number
    } | null = null
    const rollbackRecordedRemainingPayment = async () => {
      if (!recordedRemainingPayment) return
      try {
        const admin = getAdmin()
        await admin.from('payments').delete().eq('id', recordedRemainingPayment.paymentId)
        await admin
          .from('invoices')
          .update({
            status: recordedRemainingPayment.previousStatus,
            paid_amount: recordedRemainingPayment.previousPaid,
            updated_at: new Date().toISOString(),
          })
          .eq('id', recordedRemainingPayment.invoiceId)
      } catch { /* best effort compensation */ }
    }

    if (paymentInput?.method && paymentInput.type === 'remaining') {
      const { recordRemainingPayment } = await import('@/app/actions/invoice-draft')
      const remainingResult = await recordRemainingPayment(
        paymentInput.invoiceId || '',
        paymentInput.method as 'cash' | 'card' | 'bank_transfer' | 'online' | 'tabby' | 'tamara',
      )
      if (!remainingResult.success) {
        await restoreVehicleLink()
        if (registeredVehicleId) {
          try { await getAdmin().from('vehicles').delete().eq('id', registeredVehicleId) } catch { /* best effort */ }
        }
        if (rollbackReservation) {
          try { await supabase.rpc('release_booking_materials', { p_booking_id: id }) } catch { /* best effort */ }
        }
        return { success: false as const, error: remainingResult.error || 'تعذر تسجيل المبلغ المتبقي' }
      }
      recordedRemainingPayment = {
        invoiceId: paymentInput.invoiceId || '',
        paymentId: remainingResult.data.payment_id,
        previousStatus: remainingResult.data.previous_status,
        previousPaid: remainingResult.data.previous_paid,
      }
    }

    const { data, error } = await supabase
      .from('bookings')
      .update(updatePayload)
      .eq('id', id)
      .eq('status', existing.status)
      .select()
      .single()

    if (error) {
      console.error('Update booking status error:', error)
      await rollbackRecordedRemainingPayment()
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
      // Database-level transition guard (old rule): show a clear message to the
      // staff member and keep the technical detail in the server log.
      if (error.message?.includes('transition') || error.message?.includes('Invalid booking status')) {
        console.error('Booking status transition blocked by DB rule:', error.message)
        return {
          success: false as const,
          error: 'هذا التغيير غير متاح حالياً، تواصل مع مدير النظام',
        }
      }
      return { success: false as const, error: 'تعذر تحديث حالة الحجز' }
    }

    if (!data) {
      await rollbackRecordedRemainingPayment()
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
        const invoiceResult = recordedRemainingPayment
          ? { success: true as const }
          : paymentInput?.method
            ? await createInvoiceWithPayment(
                id,
                paymentInput.method as 'cash' | 'card' | 'bank_transfer' | 'online' | 'tabby' | 'tamara',
                paymentInput.type as 'full' | 'deposit',
                paymentInput.amount,
              )
            : await ensureDraftInvoiceForBooking(id)

        if (!invoiceResult.success) {
          invoiceWarning = invoiceResult.error || 'تعذر إنشاء الفاتورة التلقائية'

          if (paymentInput?.method) {
            const revertPayload: Record<string, unknown> = { status: existing.status }
            // Restore the registration exactly as it was before this attempt.
            revertPayload.vehicle_id = existing.vehicle_id ?? null
            if (entersService) {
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

    // Sync the partner referral so /admin/referrals counts, statuses and
    // commissions always match what happened in the unified bookings list.
    await syncReferralFromBooking(data as Record<string, unknown>, newStatus, targetVehicleId)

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

    // Rolling back no longer unregisters the car: a tentative car that a
    // booking already entered stays in the fleet with its data intact.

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
    let existingQuery = supabase
      .from('bookings')
      .select('id, status')
      .eq('id', id)
    const branchId = bookingBranchId(user)
    if (branchId) existingQuery = existingQuery.eq('branch_id', branchId)
    const { data: existing } = await existingQuery.maybeSingle()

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
    const branchId = bookingBranchId(user)

    const scoped = () => {
      let q = supabase.from('bookings').select('*', { count: 'exact', head: true })
      if (branchId) q = q.eq('branch_id', branchId)
      return q
    }

    // HEAD count queries return a count with no rows, so the payload no longer
    // grows with the table (it used to select every booking and count in JS).
    const results = await Promise.all([
      ...ALL_STATUSES.map((status) => scoped().eq('status', status)),
      scoped(),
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
        message: 'العميل معطّل، فعّله أولاً',
        fieldErrors: { customerPhone: 'العميل معطّل، فعّله أولاً' },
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
      const userBranchId = bookingBranchId(user)
      await admin
        .from('bookings')
        .update({
          created_by: user.auth_user_id,
          created_by_name: creatorName,
          ...(userBranchId ? { branch_id: userBranchId } : {}),
        })
        .eq('id', result.booking_id)
      await ensureBookingCustomerBranch(admin, result.booking_id, userBranchId)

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
    return { success: false as const, error: 'غير مصرح، السوبر أدمن فقط' }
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
    return { success: false as const, error: 'غير مصرح، السوبر أدمن فقط' }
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
 * Read-only stock check before payment/warranty. It never creates a vehicle,
 * links one to the booking, or leaves a reservation behind. The pending form
 * supplies the vehicle size until the user confirms the final status.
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
  if (!rl.ok) return { success: false, error: rl.error || 'محاولات كثيرة، حاول لاحقًا' }

  try {
    const admin = getAdminClient()
    let bookingQuery = admin
      .from('bookings')
      .select('id, status, vehicle_id, customer_id, branch_id, service_id, booking_items(service_id, quantity), vehicle:vehicles(id, vin, make, model, size, is_active, branch_id, customer_id)')
      .eq('id', id)
    const userBranchId = bookingBranchId(user)
    if (userBranchId) bookingQuery = bookingQuery.eq('branch_id', userBranchId)
    const { data: bookingData } = await bookingQuery.maybeSingle()
    const existing = bookingData as any

    if (!existing) {
      return { success: false, error: 'الحجز غير موجود' }
    }

    const linkedVehicle = Array.isArray(existing.vehicle) ? existing.vehicle[0] : existing.vehicle
    let vehicleForCheck = linkedVehicle

    if (vehicleInput) {
      const validationError = validateVehicleCompletionInput(vehicleInput)
      if (validationError) return { success: false, error: validationError }
    } else {
      if (
        !existing.vehicle_id
        || !String(linkedVehicle?.vin || '').trim()
        || !String(linkedVehicle?.make || '').trim()
        || !String(linkedVehicle?.model || '').trim()
      ) {
        return { success: false, error: 'أكمل بيانات السيارة أولًا (الرقم التسلسلي إلزامي) قبل متابعة الحجز' }
      }
      if (linkedVehicle?.is_active !== true) {
        return { success: false, error: 'السيارة غير مفعّلة' }
      }
      if (existing.branch_id && linkedVehicle?.branch_id && linkedVehicle.branch_id !== existing.branch_id) {
        const currentBranchVehicle = await findVehicleBySerial(String(linkedVehicle.vin), existing.branch_id)
        if (currentBranchVehicle && currentBranchVehicle.branch_id === existing.branch_id && currentBranchVehicle.is_active) {
          vehicleForCheck = currentBranchVehicle
        }
      }
    }

    const vehicleSize = vehicleInput?.size || vehicleForCheck?.size || 'medium'
    const requestedServices: { serviceId: string; quantity: number }[] = []
    if (existing.service_id) requestedServices.push({ serviceId: existing.service_id, quantity: 1 })
    for (const item of existing.booking_items || []) {
      if (item?.service_id) {
        requestedServices.push({ serviceId: item.service_id, quantity: Number(item.quantity) || 1 })
      }
    }

    const serviceIds = [...new Set(requestedServices.map(item => item.serviceId))]
    if (serviceIds.length === 0) return { success: true }

    const { data: serviceMaterials, error: materialsError } = await admin
      .from('service_materials')
      .select('service_id, material_id, expected_quantity, qty_small, qty_medium, qty_large')
      .in('service_id', serviceIds)
    if (materialsError) return { success: false, error: 'تعذر التحقق من المخزون' }

    const requiredByMaterial = new Map<string, number>()
    for (const service of requestedServices) {
      for (const material of serviceMaterials || []) {
        if (material.service_id !== service.serviceId) continue
        const sizeQuantity = vehicleSize === 'small'
          ? (material.qty_small ?? material.expected_quantity)
          : vehicleSize === 'large'
            ? (material.qty_large ?? material.expected_quantity)
            : (material.qty_medium ?? material.expected_quantity)
        const required = service.quantity * (Number(sizeQuantity) || 0)
        if (required > 0) {
          requiredByMaterial.set(material.material_id, (requiredByMaterial.get(material.material_id) || 0) + required)
        }
      }
    }

    const materialIds = [...requiredByMaterial.keys()]
    if (materialIds.length === 0) return { success: true }

    const branchId = (existing.branch_id as string | null) || null
    const [{ data: materials }, { data: branchStocks }, { data: reservations }, { data: transactions }] = await Promise.all([
      admin.from('materials').select('id, name, unit, is_active, current_stock').in('id', materialIds),
      branchId
        ? admin.from('material_stocks').select('material_id, current_stock').eq('branch_id', branchId).in('material_id', materialIds)
        : Promise.resolve({ data: [] as { material_id: string; current_stock: number }[] }),
      admin.from('inventory_reservations').select('material_id, quantity, booking_id, booking:bookings(branch_id)').eq('status', 'reserved').in('material_id', materialIds).neq('booking_id', id),
      admin.from('inventory_transactions').select('material_id, quantity, type').eq('booking_id', id).in('material_id', materialIds).in('type', ['usage', 'return']),
    ])

    const branchStockMap = new Map<string, number>()
    for (const row of branchStocks || []) branchStockMap.set(row.material_id, Number(row.current_stock) || 0)

    const otherReservedMap = new Map<string, number>()
    for (const row of (reservations || []) as any[]) {
      const reservationBooking = Array.isArray(row.booking) ? row.booking[0] : row.booking
      if ((reservationBooking?.branch_id || null) !== branchId) continue
      otherReservedMap.set(row.material_id, (otherReservedMap.get(row.material_id) || 0) + (Number(row.quantity) || 0))
    }

    const consumedMap = new Map<string, number>()
    for (const row of transactions || []) {
      consumedMap.set(row.material_id, (consumedMap.get(row.material_id) || 0) + (Number(row.quantity) || 0))
    }

    const materialMap = new Map<string, any>()
    for (const material of materials || []) materialMap.set(material.id, material)

    const shortages: { name?: string; required?: number; available?: number; unit?: string }[] = []
    for (const [materialId, required] of requiredByMaterial) {
      const material = materialMap.get(materialId)
      const netConsumed = -(consumedMap.get(materialId) || 0)
      const needed = required - Math.max(netConsumed, 0)
      if (needed <= 0) continue
      const stock = branchId
        ? (branchStockMap.get(materialId) || 0)
        : (Number(material?.current_stock) || 0)
      const available = Math.max(0, stock - (otherReservedMap.get(materialId) || 0))
      if (!material || material.is_active === false || available < needed) {
        shortages.push({
          name: material?.name || 'مادة غير موجودة',
          unit: material?.unit || '',
          required: needed,
          available,
        })
      }
    }

    if (shortages.length > 0) {
      return {
        success: false,
        error: formatInventoryShortage({ error: 'المخزون غير كافٍ للمواد المطلوبة', shortages }),
        inventoryShortage: true,
      }
    }

    return { success: true }
  } catch {
    return { success: false, error: 'تعذر التحقق من المخزون' }
  }
}
