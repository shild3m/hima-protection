'use server'

import { z } from 'zod'
import { createClient } from '@/utils/supabase/server'
import { getSupabaseAdmin, requireAuth } from '@/lib/auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { logAudit } from '@/lib/audit'
import { createNotificationsForRole } from '@/app/actions/notifications'
import { branchScope } from '@/lib/branch'

const PAGE_SIZE = 20
const MAX_PAGE_SIZE = 50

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

const PaymentSchema = z.object({
  invoice_id: z.string().uuid('معرف الفاتورة غير صحيح'),
  amount: z.number().positive('المبلغ يجب أن يكون أكبر من صفر'),
  payment_method: z.enum(['cash', 'card', 'bank_transfer', 'online', 'tabby', 'tamara'], {
    message: 'طريقة الدفع غير صحيحة',
  }),
  reference_number: z.string().max(100).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  idempotency_key: z.string().uuid().optional(),
})

type PaymentInput = z.infer<typeof PaymentSchema>

export async function recordPayment(input: PaymentInput) {
  const user = await requireAuth()
  if (!user.permissions.includes('payments:create')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const rl = await checkRateLimit('payments:create')
  if (!rl.ok) return { success: false as const, error: rl.error }

  const supabase = await createClient()
  const validated = PaymentSchema.parse(input)

  // The RPC is SECURITY DEFINER and bypasses RLS, so verify the invoice branch first.
  const branchId = branchScope(user)
  const { data: invoice } = await supabase
    .from('invoices')
    .select('id, branch_id')
    .eq('id', validated.invoice_id)
    .maybeSingle()
  if (!invoice || (branchId && invoice.branch_id !== branchId)) {
    return { success: false as const, error: 'الفاتورة غير موجودة في فرعك' }
  }

  const { data, error } = await supabase.rpc('record_payment', {
    p_invoice_id: validated.invoice_id,
    p_amount: validated.amount,
    p_payment_method: validated.payment_method,
    p_reference_number: validated.reference_number || null,
    p_notes: validated.notes || null,
    p_idempotency_key: validated.idempotency_key || null,
  })

  if (error) {
    console.error('Record payment error:', error)
    return { success: false as const, error: 'تعذر تسجيل الدفعة' }
  }

  if (data && typeof data === 'object' && 'success' in data) {
    if (data.success) {
      await logAudit({
        userId: user.auth_user_id,
        action: 'payment_recorded',
        resourceType: 'payments',
        resourceId: data.payment_id as string,
        newValues: {
          invoice_id: validated.invoice_id,
          amount: validated.amount,
          method: validated.payment_method,
        },
        branchId: invoice.branch_id,
      })
      createNotificationsForRole('payments', 'read', 'payment_received', 'دفعة جديدة', `تم تسجيل دفعة بقيمة ${validated.amount}`, 'payments', data.payment_id as string, invoice.branch_id).catch(() => {});
      return { success: true as const, data }
    } else {
      return { success: false as const, error: (data as Record<string, unknown>).error as string || 'تعذر تسجيل الدفعة' }
    }
  }

  return { success: false as const, error: 'حدث خطأ غير متوقع' }
}

export async function getPayments(
  search?: string,
  page?: number,
  pageSize?: number,
) {
  const user = await requireAuth()
  if (!user.permissions.includes('payments:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const currentPage = validatePage(page)
  const size = validatePageSize(pageSize)
  const from = (currentPage - 1) * size
  const to = from + size - 1

  try {
    const supabase = await createClient()

    /**
     * `!inner` only on the search branches (same reason as bookings: an embedded
     * filter only restricts parent rows through an inner join).
     */
    const branchId = branchScope(user)
    const buildQuery = (inner = false) => {
      const invoiceRel = inner ? 'invoices!inner' : 'invoices'
      const customerRel = inner ? 'customers!inner' : 'customers'

      let query = supabase
        .from('payments')
        .select(`
          *,
          invoice:${invoiceRel}(id, invoice_number, customer_id, total, paid_amount, status,
            customer:${customerRel}(id, full_name, phone))
        `, { count: 'exact' })
        .order('created_at', { ascending: false })
      if (branchId) query = query.eq('branch_id', branchId)
      return query
    }

    /**
     * PostgREST rejects `or=(invoice.invoice_number,invoice.customer.full_name)`
     * (PGRST100), so each searchable relation runs as its own parallel branch
     * (one round trip) and the rows are merged/deduped here.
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
      const [byReference, byInvoice, byCustomer] = await Promise.all([
        buildQuery()
          .range(0, to)
          .or(`reference_number.ilike.%${sanitized}%`),
        buildQuery(true)
          .range(0, to)
          .or(`invoice_number.ilike.%${sanitized}%`, { referencedTable: 'invoice' }),
        buildQuery(true)
          .range(0, to)
          .or(`full_name.ilike.%${sanitized}%,phone.ilike.%${sanitized}%`, {
            referencedTable: 'invoice.customer',
          }),
      ])

      const error = byReference.error || byInvoice.error || byCustomer.error
      if (error) return { data: null, error, count: null }

      const seen = new Set<string>()
      const merged = [
        ...((byReference.data || []) as any[]),
        ...((byInvoice.data || []) as any[]),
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
        // Upper bound: a row matching more than one branch is counted twice.
        count: (byReference.count || 0) + (byInvoice.count || 0) + (byCustomer.count || 0),
      }
    }

    const { data, error, count } = await runQuery()

    if (error) {
      console.error('Get payments error:', error)
      return { success: false as const, error: 'تعذر جلب المدفوعات' }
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

export async function getPayment(id: string) {
  const user = await requireAuth()
  if (!user.permissions.includes('payments:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const branchId = branchScope(user)

  try {
    const supabase = await createClient()
    let query = supabase
      .from('payments')
      .select(`
        *,
        invoice:invoices(id, invoice_number, total, paid_amount, status,
          customer:customers(id, full_name, phone),
          vehicle:vehicles(id, make, model, plate_number))
      `)
      .eq('id', id)
    if (branchId) query = query.eq('branch_id', branchId)
    const { data, error } = await query.single()

    if (error || !data) {
      return { success: false as const, error: 'الدفعة غير موجودة' }
    }

    return { success: true as const, data }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}
