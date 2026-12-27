'use server'

import { z } from 'zod'
import { createClient } from '@/utils/supabase/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { requireAuth } from '@/lib/auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { logAudit } from '@/lib/audit'
import { createNotificationsForRole } from '@/app/actions/notifications'
import { updateTag } from 'next/cache'
import { CACHE_TAGS } from '@/lib/data-cache'
import { branchScope } from '@/lib/branch'

const PAGE_SIZE = 20
const MAX_PAGE_SIZE = 50

/**
 * All invoice RPCs are SECURITY DEFINER and bypass RLS. Confirm the target row
 * belongs to the caller's branch before invoking them.
 */
async function assertInvoiceBranch(
  invoiceId: string,
  branchId: string | null,
): Promise<{ ok: boolean; branchId?: string | null; error?: string }> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('invoices')
    .select('branch_id')
    .eq('id', invoiceId)
    .maybeSingle()
  if (!data || (branchId && data.branch_id !== branchId)) {
    return { ok: false, error: 'الفاتورة غير موجودة في فرعك' }
  }
  return { ok: true, branchId: data.branch_id }
}

function sanitizeError(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues[0]?.message || 'بيانات غير صحيحة'
  }
  return 'حدث خطأ غير متوقع'
}

function formatInventoryError(error: { message?: string } | null | undefined): string {
  const raw = error?.message || ''
  const match = raw.match(/INSUFFICIENT_STOCK\|([^|]+)\|([0-9.]+)\|([0-9.]+)/i)
  if (match) {
    return `المخزون غير كافٍ لمادة ${match[1]}، المطلوب ${match[2]}، المتاح ${match[3]}`
  }
  return raw.includes('INSUFFICIENT_STOCK')
    ? 'المخزون غير كافٍ للمواد المطلوبة'
    : raw || 'تعذر تنفيذ عملية المخزون'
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

const InvoiceItemSchema = z.object({
  service_id: z.string().uuid().optional().nullable(),
  description: z.string().min(1, 'وصف العنصر مطلوب').max(500),
  quantity: z.number().positive('الكمية يجب أن تكون أكبر من صفر'),
  unit_price: z.number().min(0, 'سعر الوحدة غير صحيح'),
  discount: z.number().min(0).default(0),
  tax_rate: z.number().min(0).max(100).default(0),
})

const InvoiceSchema = z.object({
  customer_id: z.string().uuid('معرف العميل غير صحيح'),
  vehicle_id: z.string().uuid().optional().nullable(),
  booking_id: z.string().uuid().optional().nullable(),
  discount: z.number().min(0).default(0),
  tax_rate: z.number().min(0).max(100).default(0),
  notes: z.string().max(1000).optional().nullable(),
  items: z.array(InvoiceItemSchema).min(1, 'يجب إضافة عنصر واحد على الأقل'),
})

type InvoiceInput = z.infer<typeof InvoiceSchema>

export async function getInvoices(
  search?: string,
  status?: string,
  page?: number,
  pageSize?: number,
) {
  const user = await requireAuth()
  if (!user.permissions.includes('invoices:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const currentPage = validatePage(page)
  const size = validatePageSize(pageSize)
  const from = (currentPage - 1) * size
  const to = from + size - 1
  const branchId = branchScope(user)

  try {
    const supabase = await createClient()

    /**
     * `!inner` only on the search branch: it makes the embedded filter restrict
     * the parent rows. The plain listing keeps a non-inner join.
     */
    const buildQuery = (innerCustomer = false) => {
      const customerRel = innerCustomer ? 'customers!inner' : 'customers'

      let query = supabase
        .from('invoices')
        .select(`
          *,
          customer:${customerRel}(id, full_name, phone),
          vehicle:vehicles(id, make, model, plate_number),
          booking:bookings(id, status),
          items:invoice_items(id, description, quantity)
        `, { count: 'exact' })
        .order('created_at', { ascending: false })

      if (branchId) query = query.eq('branch_id', branchId)
      if (status && status !== 'all') {
        query = query.eq('status', status)
      }

      return query
    }

    /**
     * PostgREST rejects `or=(invoice_number,customer.full_name)` (PGRST100), so
     * the invoice-number and customer branches run in parallel (one round trip)
     * and are merged/deduped here.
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
      const [byNumber, byCustomer] = await Promise.all([
        buildQuery()
          .range(0, to)
          .or(`invoice_number.ilike.%${sanitized}%`),
        buildQuery(true)
          .range(0, to)
          .or(`full_name.ilike.%${sanitized}%,phone.ilike.%${sanitized}%`, {
            referencedTable: 'customer',
          }),
      ])

      const error = byNumber.error || byCustomer.error
      if (error) return { data: null, error, count: null }

      const seen = new Set<string>()
      const merged = [
        ...((byNumber.data || []) as any[]),
        ...((byCustomer.data || []) as any[]),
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
        count: (byNumber.count || 0) + (byCustomer.count || 0),
      }
    }

    const { data, error, count } = await runQuery()

    if (error) {
      console.error('Get invoices error:', error)
      return { success: false as const, error: 'تعذر جلب الفواتير' }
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
 * Lightweight invoice list for the "record payment" dropdown.
 *
 * The old code called `getInvoices(..., 1, 500)`, which is clamped to 50 rows
 * and pulled every invoice item/vehicle/booking embed. This returns only the
 * fields the select renders and filters out settled invoices in SQL.
 */
export async function getInvoiceOptions() {
  const user = await requireAuth()
  if (!user.permissions.includes('invoices:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const branchId = branchScope(user)

  try {
    const supabase = await createClient()
    let query = supabase
      .from('invoices')
      .select('id, invoice_number, total, paid_amount, status, customer:customers(full_name)')
      .neq('status', 'cancelled')
      .neq('status', 'paid')
      .neq('status', 'refunded')
      .order('created_at', { ascending: false })
      .limit(1000)
    if (branchId) query = query.eq('branch_id', branchId)
    const { data, error } = await query

    if (error) {
      console.error('Get invoice options error:', error)
      return { success: false as const, error: 'تعذر جلب الفواتير' }
    }

    const rows = (data || []).filter(
      (i: { total: number; paid_amount: number }) => Number(i.paid_amount) < Number(i.total)
    )
    return { success: true as const, data: rows }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function getInvoice(id: string) {
  const user = await requireAuth()
  if (!user.permissions.includes('invoices:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const branchId = branchScope(user)

  try {
    const supabase = await createClient()
    const [{ data, error }, itemsResult, paymentsResult] = await Promise.all([
      (() => {
        let q = supabase
          .from('invoices')
          .select(`
            *,
            customer:customers(id, full_name, phone, email),
            vehicle:vehicles(id, make, model, year, plate_number),
            booking:bookings(id, status, preferred_date)
          `)
          .eq('id', id)
        if (branchId) q = q.eq('branch_id', branchId)
        return q.single()
      })(),
      supabase
        .from('invoice_items')
        .select('*, service:services(id, name)')
        .eq('invoice_id', id)
        .order('created_at', { ascending: true }),
      supabase
        .from('payments')
        .select('id, amount, payment_method, paid_at, notes, created_at')
        .eq('invoice_id', id)
        .order('paid_at', { ascending: true }),
    ])

    if (error || !data) {
      return { success: false as const, error: 'الفاتورة غير موجودة' }
    }

    return {
      success: true as const,
      data: { ...data, items: itemsResult.data || [], payments: paymentsResult.data || [] },
    }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function createInvoice(input: InvoiceInput) {
  const user = await requireAuth()
  if (!user.permissions.includes('invoices:create')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const rl = await checkRateLimit('invoices:create')
  if (!rl.ok) return { success: false as const, error: rl.error }

  try {
    const validated = InvoiceSchema.parse(input)
    const supabase = await createClient()

    // Inactive customers cannot get new invoices (admin must reactivate first).
    const adminCheck = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )
    const { data: customer } = await adminCheck
      .from('customers')
      .select('is_active, branch_id')
      .eq('id', validated.customer_id)
      .maybeSingle()

    if (!customer) {
      return { success: false as const, error: 'العميل غير موجود' }
    }
    const branchId = branchScope(user)
    if (branchId && customer.branch_id !== branchId) {
      return { success: false as const, error: 'العميل غير موجود في فرعك' }
    }
    if (customer.is_active === false) {
      return { success: false as const, error: 'العميل معطّل، فعّله أولاً' }
    }

    const items = validated.items.map(item => ({
      service_id: item.service_id || null,
      description: item.description,
      quantity: item.quantity,
      unit_price: item.unit_price,
      discount: item.discount,
      tax_rate: item.tax_rate,
    }))

    const { data, error } = await supabase.rpc('create_invoice', {
      p_customer_id: validated.customer_id,
      p_vehicle_id: validated.vehicle_id || null,
      p_booking_id: validated.booking_id || null,
      p_discount: validated.discount,
      p_tax_rate: validated.tax_rate,
      p_notes: validated.notes || null,
      p_items: items,
    })

    if (error) {
      console.error('Create invoice RPC error:', error)
      return { success: false as const, error: 'تعذر إنشاء الفاتورة' }
    }

    if (!data || !data.success) {
      return { success: false as const, error: data?.error || 'تعذر إنشاء الفاتورة' }
    }

    await logAudit({ userId: user.auth_user_id, action: 'create', resourceType: 'invoices', resourceId: data.data?.id || null, newValues: { customer_id: validated.customer_id }, branchId: customer.branch_id })

    return { success: true as const, data }
  } catch (err) {
    return { success: false as const, error: sanitizeError(err) }
  }
}

export async function issueInvoice(id: string) {
  const user = await requireAuth()
  if (!user.permissions.includes('invoices:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const rl = await checkRateLimit('invoices:update')
  if (!rl.ok) return { success: false as const, error: rl.error }

  try {
    const supabase = await createClient()

    const branchCheck = await assertInvoiceBranch(id, branchScope(user))
    if (!branchCheck.ok) return { success: false as const, error: branchCheck.error }

    const { data: existing } = await supabase
      .from('invoices')
      .select('id, status')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return { success: false as const, error: 'الفاتورة غير موجودة' }
    }

    if (existing.status !== 'draft') {
      return { success: false as const, error: 'يمكن إصدار الفواتير المسودة فقط' }
    }

    const { data, error } = await supabase.rpc('issue_invoice_with_materials', {
      p_invoice_id: id,
    })

    if (error) {
      console.error('Issue invoice error:', error)
      return { success: false as const, error: formatInventoryError(error) }
    }

    if (!data?.success) {
      return { success: false as const, error: data?.error || 'تعذر إصدار الفاتورة' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'invoice_issued',
      resourceType: 'invoices',
      resourceId: id,
      branchId: branchCheck.branchId,
    })

    createNotificationsForRole('invoices', 'read', 'invoice_issued', 'فاتورة جديدة', `تم إصدار فاتورة ${data.invoice_number || id.slice(0, 8)}`, 'invoices', id, branchCheck.branchId).catch(() => {});

    updateTag(CACHE_TAGS.materials)
    return { success: true as const, data }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function cancelInvoice(id: string) {
  const user = await requireAuth()
  if (!user.permissions.includes('invoices:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const rl = await checkRateLimit('invoices:update')
  if (!rl.ok) return { success: false as const, error: rl.error }

  try {
    const branchCheck = await assertInvoiceBranch(id, branchScope(user))
    if (!branchCheck.ok) return { success: false as const, error: branchCheck.error }

    const supabase = await createClient()

    const { data, error } = await supabase.rpc('cancel_invoice_with_materials', {
      p_invoice_id: id,
    })

    if (error) {
      console.error('Cancel invoice RPC error:', error)
      return { success: false as const, error: formatInventoryError(error) }
    }

    if (!data || typeof data !== 'object' || !('success' in data)) {
      return { success: false as const, error: 'تعذر إلغاء الفاتورة' }
    }

    if (!(data as Record<string, unknown>).success) {
      return {
        success: false as const,
        error: ((data as Record<string, unknown>).error as string) || 'تعذر إلغاء الفاتورة',
      }
    }

    updateTag(CACHE_TAGS.materials)
    return { success: true as const, data }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function updateInvoice(id: string, input: Partial<InvoiceInput>) {
  const user = await requireAuth()
  if (!user.permissions.includes('invoices:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const rl = await checkRateLimit('invoices:update')
  if (!rl.ok) return { success: false as const, error: rl.error }

  try {
    const branchCheck = await assertInvoiceBranch(id, branchScope(user))
    if (!branchCheck.ok) return { success: false as const, error: branchCheck.error }

    const supabase = await createClient()

    let items: { service_id: string | null; description: string; quantity: number; unit_price: number; discount: number; tax_rate: number }[] | undefined
    if (input.items) {
      items = input.items.map(item => ({
        service_id: item.service_id || null,
        description: item.description,
        quantity: item.quantity,
        unit_price: item.unit_price,
        discount: item.discount,
        tax_rate: item.tax_rate,
      }))
    }

    const { data, error } = await supabase.rpc('update_invoice', {
      p_invoice_id: id,
      p_discount: input.discount ?? null,
      p_tax_rate: input.tax_rate ?? null,
      p_notes: input.notes ?? null,
      p_items: items ?? null,
    })

    if (error) {
      console.error('Update invoice RPC error:', error)
      return { success: false as const, error: 'تعذر تحديث الفاتورة' }
    }

    if (!data || !data.success) {
      return { success: false as const, error: data?.error || 'تعذر تحديث الفاتورة' }
    }

    await logAudit({ userId: user.auth_user_id, action: 'update', resourceType: 'invoices', resourceId: id, newValues: input, branchId: branchCheck.branchId })

    return { success: true as const, data }
  } catch (err) {
    return { success: false as const, error: sanitizeError(err) }
  }
}

export async function refundInvoice(id: string, reason?: string) {
  const user = await requireAuth()
  if (!user.permissions.includes('invoices:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const rl = await checkRateLimit('invoices:update')
  if (!rl.ok) return { success: false as const, error: rl.error }

  try {
    const branchCheck = await assertInvoiceBranch(id, branchScope(user))
    if (!branchCheck.ok) return { success: false as const, error: branchCheck.error }

    const supabase = await createClient()

    const { data, error } = await supabase.rpc('refund_invoice_with_materials', {
      p_invoice_id: id,
      p_reason: reason || null,
    })

    if (error) {
      console.error('Refund invoice error:', error)
      return { success: false as const, error: formatInventoryError(error) }
    }

    if (!data || typeof data !== 'object' || !('success' in data)) {
      return { success: false as const, error: 'تعذر استرجاع الفاتورة' }
    }

    if (!(data as Record<string, unknown>).success) {
      return { success: false as const, error: (data as Record<string, unknown>).error as string || 'تعذر استرجاع الفاتورة' }
    }

    updateTag(CACHE_TAGS.materials)
    return { success: true as const, data }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function getInvoiceStats() {
  const user = await requireAuth()
  if (!user.permissions.includes('invoices:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const branchId = branchScope(user)

  try {
    const supabase = await createClient()

    const STATUSES = ['draft', 'issued', 'partially_paid', 'paid', 'cancelled', 'refunded'] as const
    const counts: Record<string, number> = {}

    // HEAD count queries return a count with no rows, so the payload no longer
    // grows with the table (it used to select every invoice and count in JS).
    const scoped = () => {
      let q = supabase.from('invoices').select('*', { count: 'exact', head: true })
      if (branchId) q = q.eq('branch_id', branchId)
      return q
    }
    const results = await Promise.all([
      ...STATUSES.map((status) => scoped().eq('status', status)),
      scoped(),
    ])

    const failed = results.find((r) => r.error)
    if (failed?.error) {
      console.error('Get invoice stats error:', failed.error)
      return { success: false as const, error: 'تعذر جلب إحصائيات الفواتير' }
    }

    STATUSES.forEach((status, i) => { counts[status] = results[i].count || 0 })
    const total = results[results.length - 1].count || 0

    return {
      success: true as const,
      data: { counts, total },
    }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

const ExportSchema = z.object({
  invoice_id: z.string().uuid('معرف الفاتورة غير صحيح'),
  payment_method: z.enum(['cash', 'card', 'bank_transfer', 'online', 'tabby', 'tamara'], {
    message: 'طريقة الدفع غير صحيحة',
  }),
})

export async function exportInvoice(input: {
  invoice_id: string
  payment_method: 'cash' | 'card' | 'bank_transfer' | 'online' | 'tabby' | 'tamara'
}) {
  const user = await requireAuth()
  if (!user.permissions.includes('invoices:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }
  if (!user.permissions.includes('payments:create')) {
    return { success: false as const, error: 'لا تملك صلاحية تسجيل الدفعات' }
  }
  if (!user.permissions.includes('inventory:usage')) {
    return { success: false as const, error: 'لا تملك صلاحية استخدام المخزون' }
  }

  const rl = await checkRateLimit('invoices:export')
  if (!rl.ok) return { success: false as const, error: rl.error }

  try {
    const validated = ExportSchema.parse(input)
    const branchCheck = await assertInvoiceBranch(validated.invoice_id, branchScope(user))
    if (!branchCheck.ok) return { success: false as const, error: branchCheck.error }

    const supabase = await createClient()

    const { data, error } = await supabase.rpc('export_invoice_with_materials', {
      p_invoice_id: validated.invoice_id,
      p_payment_method: validated.payment_method,
      p_idempotency_key: `export_${validated.invoice_id}`,
    })

    if (error) {
      console.error('Export invoice RPC error:', error)
      return { success: false as const, error: formatInventoryError(error) }
    }

    if (!data || !data.success) {
      return { success: false as const, error: data?.error || 'تعذر تصدير الفاتورة' }
    }

    updateTag(CACHE_TAGS.materials)

    return { success: true as const, data }
  } catch (err) {
    if (err instanceof z.ZodError) {
      return { success: false as const, error: err.issues[0]?.message || 'بيانات غير صحيحة' }
    }
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

/**
 * The single system-wide delete code (same code used for bookings/customers).
 * Only the super admin may hard-delete invoices, and only with that code.
 */
async function verifyDeleteToken(tokenHash: string): Promise<{ ok: boolean; error?: string }> {
  const supabase = await createClient()
  const { data: setting } = await supabase
    .from('system_settings')
    .select('value')
    .eq('key', 'booking_delete_secret')
    .maybeSingle()

  if (!setting?.value || tokenHash !== setting.value) {
    return { ok: false, error: 'رمز الحذف غير صحيح' }
  }
  return { ok: true }
}

export async function deleteInvoice(id: string, tokenHash: string) {
  const user = await requireAuth()
  if (user.role_name !== 'super_admin') {
    return { success: false as const, error: 'غير مصرح، السوبر أدمن فقط' }
  }

  try {
    const tokenCheck = await verifyDeleteToken(tokenHash)
    if (!tokenCheck.ok) return { success: false as const, error: tokenCheck.error }

    const rl = await checkRateLimit('invoices:delete')
    if (!rl.ok) return { success: false as const, error: rl.error }

    const supabase = await createClient()
    const { data: existing } = await supabase
      .from('invoices')
      .select('id, status, invoice_number')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return { success: false as const, error: 'الفاتورة غير موجودة' }
    }

    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    // payments.invoice_id is RESTRICT, invoice_items cascade, notifications
    // have no foreign key.
    await admin.from('notifications').delete().eq('resource_id', id).eq('resource_type', 'invoices')
    await admin.from('payments').delete().eq('invoice_id', id)

    const { error } = await admin.from('invoices').delete().eq('id', id)
    if (error) {
      console.error('Delete invoice error:', error)
      return { success: false as const, error: 'تعذر حذف الفاتورة' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'admin_invoice_deleted',
      resourceType: 'invoices',
      resourceId: id,
      oldValues: { status: existing.status, invoice_number: existing.invoice_number },
    })

    return { success: true as const }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function deleteInvoices(ids: string[], tokenHash: string) {
  const user = await requireAuth()
  if (user.role_name !== 'super_admin') {
    return { success: false as const, error: 'غير مصرح، السوبر أدمن فقط' }
  }

  const uniqueIds = Array.from(
    new Set((ids || []).filter((id): id is string => typeof id === 'string' && id.length > 0))
  )
  if (uniqueIds.length === 0) {
    return { success: false as const, error: 'لم يتم تحديد أي فاتورة' }
  }

  try {
    const tokenCheck = await verifyDeleteToken(tokenHash)
    if (!tokenCheck.ok) return { success: false as const, error: tokenCheck.error }

    const rl = await checkRateLimit('invoices:delete')
    if (!rl.ok) return { success: false as const, error: rl.error }

    const supabase = await createClient()
    const { data: existing, error: loadError } = await supabase
      .from('invoices')
      .select('id, status, invoice_number')
      .in('id', uniqueIds)

    if (loadError) {
      return { success: false as const, error: 'تعذر تحميل الفواتير المحددة' }
    }

    const found = existing || []
    if (found.length === 0) {
      return { success: false as const, error: 'الفواتير المحددة غير موجودة' }
    }

    const admin = createAdminClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    const foundIds = found.map((inv) => inv.id)

    await admin.from('notifications').delete().in('resource_id', foundIds).eq('resource_type', 'invoices')

    const { error: paymentsError } = await admin.from('payments').delete().in('invoice_id', foundIds)
    if (paymentsError) {
      console.error('Bulk delete invoice payments error:', paymentsError)
      return { success: false as const, error: 'تعذر حذف مدفوعات الفواتير المحددة' }
    }

    const { error } = await admin.from('invoices').delete().in('id', foundIds)
    if (error) {
      console.error('Bulk delete invoices error:', error)
      return { success: false as const, error: 'تعذر حذف الفواتير المحددة' }
    }

    await Promise.all(found.map((inv) => logAudit({
      userId: user.auth_user_id,
      action: 'admin_invoice_deleted',
      resourceType: 'invoices',
      resourceId: inv.id,
      oldValues: { status: inv.status, invoice_number: inv.invoice_number, bulk: true, bulk_count: found.length },
    })))

    return { success: true as const, deleted: found.length }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}
