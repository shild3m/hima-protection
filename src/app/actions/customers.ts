'use server'

import { z } from 'zod'
import { timingSafeEqual } from 'crypto'
import { createClient } from '@/utils/supabase/server'
import { getSupabaseAdmin, requireAuth } from '@/lib/auth'
import { logAudit } from '@/lib/audit'
import { branchScope } from '@/lib/branch'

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

const CustomerSchema = z.object({
  full_name: z.string().min(1, 'اسم العميل مطلوب').max(200),
  phone: z.string().regex(/^0\d{9}$/, 'رقم الجوال يجب أن يبدأ بـ 0 ويتكون من 10 أرقام'),
  email: z.string().regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'البريد الإلكتروني غير صحيح').optional().or(z.literal('')).nullable(),
  source: z.enum(['walk_in', 'referral', 'online', 'social', 'phone']).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  is_active: z.boolean().default(true),
})

type CustomerInput = z.infer<typeof CustomerSchema>

function normalizePhone(phone: string): string {
  return phone.replace(/[\s\-()]/g, '').trim()
}

export async function getCustomers(
  search?: string,
  page?: number,
  pageSize?: number,
  status?: 'active' | 'inactive'
) {
  const user = await requireAuth()
  if (!user.permissions.includes('customers:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const currentPage = validatePage(page)
  const size = validatePageSize(pageSize)
  const from = (currentPage - 1) * size
  const to = from + size - 1
  const branchId = branchScope(user)

  try {
    const supabase = await createClient()
    let query = supabase
      .from('customers')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to)

    if (branchId) query = query.eq('branch_id', branchId)

    if (status === 'active' || status === 'inactive') {
      query = query.eq('is_active', status === 'active')
    }

    if (search && search.trim()) {
      const sanitized = sanitizeSearch(search)
      query = query.or(`full_name.ilike.%${sanitized}%,phone.ilike.%${sanitized}%`)
    }

    const { data, error, count } = await query

    if (error) {
      console.error('Get customers error:', error)
      return { success: false as const, error: 'تعذر جلب العملاء' }
    }

    return {
      success: true as const,
      data: data || [],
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

/**
 * Lightweight customer list for dropdowns.
 *
 * The generic `getCustomers` clamps page size to 50 (the old dropdown called it
 * with 500 and silently lost rows). This returns the columns a select actually
 * needs and does not compute counts or embed stats.
 */
export async function getCustomerOptions() {
  const user = await requireAuth()
  if (!user.permissions.includes('customers:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const branchId = branchScope(user)

  try {
    const supabase = await createClient()
    let query = supabase
      .from('customers')
      .select('id, full_name, phone, is_active')
      .order('full_name', { ascending: true })
      .limit(1000)
    if (branchId) query = query.eq('branch_id', branchId)
    const { data, error } = await query

    if (error) {
      console.error('Get customer options error:', error)
      return { success: false as const, error: 'تعذر جلب العملاء' }
    }

    return { success: true as const, data: data || [] }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function getCustomer(id: string) {
  const user = await requireAuth()
  if (!user.permissions.includes('customers:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const branchId = branchScope(user)

  try {
    const supabase = await createClient()
    let query = supabase
      .from('customers')
      .select('*')
      .eq('id', id)
    if (branchId) query = query.eq('branch_id', branchId)
    const { data, error } = await query.single()

    if (error || !data) {
      return { success: false as const, error: 'العميل غير موجود' }
    }

    return { success: true as const, data }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function getCustomerVehicles(customerId: string) {
  const user = await requireAuth()
  if (!user.permissions.includes('vehicles:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const branchId = branchScope(user)

  try {
    const supabase = await createClient()
    let query = supabase
      .from('vehicles')
      .select('*')
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false })
    if (branchId) query = query.eq('branch_id', branchId)
    const { data, error } = await query

    if (error) {
      console.error('Get customer vehicles error:', error)
      return { success: false as const, error: 'تعذر جلب مركبات العميل' }
    }

    return { success: true as const, data: data || [] }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function createCustomer(input: CustomerInput) {
  const user = await requireAuth()
  if (!user.permissions.includes('customers:create')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const branchId = branchScope(user)

  try {
    const validated = CustomerSchema.parse(input)
    const supabase = await createClient()
    const normalizedPhone = normalizePhone(validated.phone)

    let existingQuery = supabase
      .from('customers')
      .select('id, full_name')
      .eq('phone', normalizedPhone)
    if (branchId) existingQuery = existingQuery.eq('branch_id', branchId)
    const { data: existing } = await existingQuery.maybeSingle()

    if (existing) {
      return { success: false as const, error: `عميل بنفس رقم الجوال موجود بالفعل (${existing.full_name})` }
    }

    const { data, error } = await supabase
      .from('customers')
      .insert({
        full_name: validated.full_name.trim(),
        phone: normalizedPhone,
        email: validated.email || null,
        source: validated.source || null,
        notes: validated.notes || null,
        is_active: validated.is_active,
        branch_id: branchId,
      })
      .select()
      .single()

    if (error) {
      console.error('Create customer error:', error)
      return { success: false as const, error: 'تعذر إنشاء العميل' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'customer_created',
      resourceType: 'customers',
      resourceId: data.id,
      newValues: { full_name: data.full_name, source: data.source, is_active: data.is_active },
      branchId: data.branch_id,
    })

    return { success: true as const, data }
  } catch (err) {
    return { success: false as const, error: sanitizeError(err) }
  }
}

export async function updateCustomer(id: string, input: Partial<CustomerInput>) {
  const user = await requireAuth()
  if (!user.permissions.includes('customers:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const branchId = branchScope(user)

  try {
    const supabase = await createClient()

    let existingQuery = supabase
      .from('customers')
      .select('id, full_name, phone, email, source, notes, is_active, branch_id')
      .eq('id', id)
    if (branchId) existingQuery = existingQuery.eq('branch_id', branchId)
    const { data: existing } = await existingQuery.maybeSingle()

    if (!existing) {
      return { success: false as const, error: 'العميل غير موجود' }
    }

    const validated = CustomerSchema.partial().parse(input)
    const updateData: Record<string, unknown> = {}

    if (validated.full_name !== undefined) updateData.full_name = validated.full_name.trim()
    if (validated.phone !== undefined) {
      const normalizedPhone = normalizePhone(validated.phone)
      let conflictQuery = supabase
        .from('customers')
        .select('id')
        .eq('phone', normalizedPhone)
        .neq('id', id)
      if (branchId) conflictQuery = conflictQuery.eq('branch_id', branchId)
      const { data: phoneConflict } = await conflictQuery.maybeSingle()

      if (phoneConflict) {
        return { success: false as const, error: 'رقم الجوال مستخدم بالفعل بعميل آخر' }
      }
      updateData.phone = normalizedPhone
    }
    if (validated.email !== undefined) updateData.email = validated.email || null
    if (validated.source !== undefined) updateData.source = validated.source || null
    if (validated.notes !== undefined) updateData.notes = validated.notes || null
    if (validated.is_active !== undefined) updateData.is_active = validated.is_active

    if (Object.keys(updateData).length === 0) {
      return { success: false as const, error: 'لا توجد تغييرات للحفظ' }
    }

    const { data, error } = await supabase
      .from('customers')
      .update(updateData)
      .eq('id', id)
      .select()
      .single()

    if (error) {
      console.error('Update customer error:', error)
      return { success: false as const, error: 'تعذر تحديث العميل' }
    }

    const oldValues: Record<string, unknown> = {}
    const newValues: Record<string, unknown> = {}
    for (const key of Object.keys(updateData)) {
      if ((existing as Record<string, unknown>)[key] !== updateData[key]) {
        oldValues[key] = (existing as Record<string, unknown>)[key]
        newValues[key] = updateData[key]
      }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'customer_updated',
      resourceType: 'customers',
      resourceId: id,
      oldValues: Object.keys(oldValues).length > 0 ? oldValues : undefined,
      newValues: Object.keys(newValues).length > 0 ? newValues : undefined,
      branchId: existing.branch_id,
    })

    return { success: true as const, data }
  } catch (err) {
    return { success: false as const, error: sanitizeError(err) }
  }
}

export async function toggleCustomerStatus(id: string) {
  const user = await requireAuth()
  if (!user.permissions.includes('customers:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const branchId = branchScope(user)

  try {
    const supabase = await createClient()

    let existingQuery = supabase
      .from('customers')
      .select('id, is_active, branch_id')
      .eq('id', id)
    if (branchId) existingQuery = existingQuery.eq('branch_id', branchId)
    const { data: existing } = await existingQuery.maybeSingle()

    if (!existing) {
      return { success: false as const, error: 'العميل غير موجود' }
    }

    const newStatus = !existing.is_active

    const { data, error } = await supabase
      .from('customers')
      .update({ is_active: newStatus })
      .eq('id', id)
      .select()
      .single()

    if (error) {
      console.error('Toggle customer error:', error)
      return { success: false as const, error: 'تعذر تغيير حالة العميل' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: newStatus ? 'customer_activated' : 'customer_deactivated',
      resourceType: 'customers',
      resourceId: id,
      oldValues: { is_active: existing.is_active },
      newValues: { is_active: newStatus },
      branchId: existing.branch_id,
    })

    return { success: true as const, data }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

// Failed attempts are tracked per server instance. This is a best-effort guard
// against guessing the delete code; the code itself is verified server-side and
// never logged.
const DELETE_WINDOW_MS = 10 * 60 * 1000
const DELETE_MAX_ATTEMPTS = 5
const deleteAttempts = new Map<string, { count: number; resetAt: number }>()

function checkDeleteAttempts(userId: string) {
  const now = Date.now()
  const entry = deleteAttempts.get(userId)
  if (!entry || entry.resetAt <= now) {
    deleteAttempts.delete(userId)
    return { ok: true as const }
  }
  if (entry.count >= DELETE_MAX_ATTEMPTS) {
    return {
      ok: false as const,
      error: `تم تجاوز عدد المحاولات. حاول بعد ${Math.max(1, Math.ceil((entry.resetAt - now) / 60000))} دقيقة`,
    }
  }
  return { ok: true as const }
}

function recordDeleteFailure(userId: string) {
  const now = Date.now()
  const entry = deleteAttempts.get(userId)
  if (!entry || entry.resetAt <= now) {
    deleteAttempts.set(userId, { count: 1, resetAt: now + DELETE_WINDOW_MS })
    return
  }
  entry.count += 1
}

function clearDeleteAttempts(userId: string) {
  deleteAttempts.delete(userId)
}

function safeEqual(a: string, b: string) {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return timingSafeEqual(bufA, bufB)
}

/**
 * Super-admin-only customer deletion.
 *
 * Permanently removes the customer along with their vehicles, bookings,
 * invoices and payments. Requires the delete code that is managed from
 * Settings. There is no soft-delete path; disabling a customer uses
 * `toggleCustomerStatus` instead.
 */
export async function deleteCustomerSecure(id: string, tokenHash: string) {
  const user = await requireAuth()
  if (user.role_name !== 'super_admin' || !user.permissions.includes('customers:delete')) {
    return { success: false as const, error: 'لا تملك صلاحية حذف' }
  }
  if (!/^[a-f0-9]{64}$/i.test(tokenHash)) {
    return { success: false as const, error: 'الرمز الخاص غير صحيح' }
  }

  const branchId = branchScope(user)

  const attempt = checkDeleteAttempts(user.auth_user_id)
  if (!attempt.ok) {
    return { success: false as const, error: attempt.error }
  }

  try {
    const admin = getSupabaseAdmin()

    const { data: setting } = await admin
      .from('system_settings')
      .select('value')
      .eq('key', 'booking_delete_secret')
      .maybeSingle()

    if (!setting?.value || !safeEqual(tokenHash.toLowerCase(), String(setting.value).toLowerCase())) {
      recordDeleteFailure(user.auth_user_id)
      return { success: false as const, error: 'الرمز الخاص غير صحيح' }
    }
    clearDeleteAttempts(user.auth_user_id)

    let customerQuery = admin
      .from('customers')
      .select('id, full_name, phone, is_active, branch_id')
      .eq('id', id)
    if (branchId) customerQuery = customerQuery.eq('branch_id', branchId)
    const { data: customer } = await customerQuery.maybeSingle()

    if (!customer) {
      return { success: false as const, error: 'العميل غير موجود' }
    }

    // Collect related rows first so the response can report exactly what was
    // removed and so deletes run in dependency order.
    const [bookingsRes, invoicesRes, vehiclesRes] = await Promise.all([
      admin.from('bookings').select('id').eq('customer_id', id),
      admin.from('invoices').select('id').eq('customer_id', id),
      admin.from('vehicles').select('id').eq('customer_id', id),
    ])

    if (bookingsRes.error || invoicesRes.error || vehiclesRes.error) {
      console.error('Load customer relations error:', bookingsRes.error || invoicesRes.error || vehiclesRes.error)
      return { success: false as const, error: 'تعذر تحميل سجلات العميل' }
    }

    const bookingIds = (bookingsRes.data || []).map((row) => row.id)
    const invoiceIds = (invoicesRes.data || []).map((row) => row.id)
    const vehicleIds = (vehiclesRes.data || []).map((row) => row.id)

    let paymentIds: string[] = []
    if (invoiceIds.length > 0) {
      const { data: payments, error } = await admin
        .from('payments')
        .select('id')
        .in('invoice_id', invoiceIds)
      if (error) {
        console.error('Load customer payments error:', error)
        return { success: false as const, error: 'تعذر تحميل مدفوعات العميل' }
      }
      paymentIds = (payments || []).map((row) => row.id)
    }

    // Notifications are not foreign-keyed, so clean them explicitly.
    if (bookingIds.length > 0) {
      await admin.from('notifications').delete().in('resource_id', bookingIds).eq('resource_type', 'bookings')
    }
    if (invoiceIds.length > 0) {
      await admin.from('notifications').delete().in('resource_id', invoiceIds).eq('resource_type', 'invoices')
    }
    if (paymentIds.length > 0) {
      await admin.from('notifications').delete().in('resource_id', paymentIds).eq('resource_type', 'payments')
    }
    await admin.from('notifications').delete().eq('resource_id', id).eq('resource_type', 'customers')

    if (paymentIds.length > 0) {
      const { error } = await admin.from('payments').delete().in('id', paymentIds)
      if (error) {
        console.error('Hard delete payments error:', error)
        return { success: false as const, error: 'تعذر حذف مدفوعات العميل' }
      }
    }

    if (invoiceIds.length > 0) {
      const { error } = await admin.from('invoices').delete().in('id', invoiceIds)
      if (error) {
        console.error('Hard delete invoices error:', error)
        return { success: false as const, error: 'تعذر حذف فواتير العميل' }
      }
    }

    if (bookingIds.length > 0) {
      const { error } = await admin.from('bookings').delete().in('id', bookingIds)
      if (error) {
        console.error('Hard delete bookings error:', error)
        return { success: false as const, error: 'تعذر حذف حجوزات العميل' }
      }
    }

    // A vehicle may be shared with bookings/invoices that belong to other
    // customers. Those rows are kept, so the vehicle must stay as well; link it
    // to the most recent other customer instead of deleting it.
    let deletedVehicleCount = 0
    let keptVehicleCount = 0
    for (const vehicleId of vehicleIds) {
      const [bookingRef, invoiceRef] = await Promise.all([
        admin
          .from('bookings')
          .select('customer_id, created_at')
          .eq('vehicle_id', vehicleId)
          .neq('customer_id', id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        admin
          .from('invoices')
          .select('customer_id, created_at')
          .eq('vehicle_id', vehicleId)
          .neq('customer_id', id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ])

      if (bookingRef.error || invoiceRef.error) {
        console.error('Load shared vehicle references error:', bookingRef.error || invoiceRef.error)
        return { success: false as const, error: 'تعذر التحقق من مركبات العميل' }
      }

      const references = [bookingRef.data, invoiceRef.data].filter(
        (row): row is { customer_id: string; created_at: string } => Boolean(row?.customer_id)
      )

      if (references.length === 0) {
        await admin.from('notifications').delete().eq('resource_id', vehicleId).eq('resource_type', 'vehicles')
        const { error } = await admin.from('vehicles').delete().eq('id', vehicleId)
        if (error) {
          console.error('Hard delete vehicles error:', error)
          return { success: false as const, error: 'تعذر حذف مركبات العميل' }
        }
        deletedVehicleCount += 1
        continue
      }

      references.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      const newOwnerId = references[0].customer_id

      const { error } = await admin
        .from('vehicles')
        .update({ customer_id: newOwnerId })
        .eq('id', vehicleId)

      if (error) {
        console.error('Reassign shared vehicle error:', error)
        return { success: false as const, error: 'تعذر الاحتفاظ بمركبة مشتركة' }
      }
      keptVehicleCount += 1
    }

    const { error: customerError } = await admin.from('customers').delete().eq('id', id)
    if (customerError) {
      console.error('Hard delete customer error:', customerError)
      return { success: false as const, error: 'تعذر حذف العميل' }
    }

    const deleted = {
      vehicles: deletedVehicleCount,
      bookings: bookingIds.length,
      invoices: invoiceIds.length,
      payments: paymentIds.length,
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'customer_hard_deleted',
      resourceType: 'customers',
      resourceId: id,
      oldValues: { full_name: customer.full_name, phone: customer.phone },
      newValues: { ...deleted, keptVehicles: keptVehicleCount },
      branchId: customer.branch_id,
    })

    return { success: true as const, deleted, keptVehicles: keptVehicleCount }
  } catch (err) {
    console.error('Delete customer secure error:', err)
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}
