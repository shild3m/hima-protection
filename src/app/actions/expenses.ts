'use server'

import { z } from 'zod'
import { createClient } from '@/utils/supabase/server'
import { requireAuth, getSupabaseAdmin } from '@/lib/auth'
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

const ExpenseSchema = z.object({
  title: z.string().min(1, 'عنوان المصروف مطلوب').max(200),
  amount: z.number().positive('المبلغ يجب أن يكون أكبر من صفر'),
  expense_date: z.string().min(1, 'التاريخ مطلوب').refine((val) => {
    const d = new Date(val)
    return !isNaN(d.getTime())
  }, 'التاريخ غير صحيح'),
  notes: z.string().max(1000).optional().nullable(),
  branch_id: z.string().uuid('الفرع غير صحيح').optional().nullable(),
})

type ExpenseInput = z.infer<typeof ExpenseSchema>

export interface ExpenseRecord {
  id: string
  title: string
  amount: number
  expense_date: string
  notes: string | null
  created_by: string | null
  created_at: string
  branch_id: string | null
  branch_name?: string | null
  category?: string | null
  source_type?: string | null
  inventory_transaction_id?: string | null
}

export interface ExpenseBranch {
  id: string
  name: string
}

export interface ExpenseBranchSummary {
  branch_id: string | null
  branch_name: string
  count: number
  total_amount: number
}

export interface ExpensePagination {
  page: number
  pageSize: number
  total: number
  totalPages: number
}

export type ExpensesListResult =
  | {
      success: true
      data: ExpenseRecord[]
      branches: ExpenseBranch[]
      branchSummaries: ExpenseBranchSummary[]
      pagination: ExpensePagination | null
    }
  | { success: false; error: string }

export async function getExpenses(
  search?: string,
  page?: number,
  pageSize?: number,
  branchFilter?: string,
): Promise<ExpensesListResult> {
  const user = await requireAuth()
  if (!user.permissions.includes('expenses:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const currentPage = validatePage(page)
  const size = validatePageSize(pageSize)
  const from = (currentPage - 1) * size
  const to = from + size - 1
  const branchId = branchScope(user)
  const isSuperAdmin = user.role_name === 'super_admin'
  const unassignedOnly = isSuperAdmin && branchFilter === 'unassigned'
  const selectedBranchId = branchId || (isSuperAdmin && branchFilter && branchFilter !== 'all' && branchFilter !== 'unassigned' ? branchFilter : null)
  const loadAllSuperAdmin = isSuperAdmin && !selectedBranchId && !unassignedOnly

  try {
    const admin = getSupabaseAdmin()
    let query = admin
      .from('expenses')
      .select('*, branch:branches(id, name)', { count: 'exact' })
      .order('expense_date', { ascending: false })

    if (unassignedOnly) query = query.is('branch_id', null)
    else if (selectedBranchId) query = query.eq('branch_id', selectedBranchId)

    if (search && search.trim()) {
      const sanitized = sanitizeSearch(search)
      query = query.or(`title.ilike.%${sanitized}%,notes.ilike.%${sanitized}%`)
    }

    query = loadAllSuperAdmin ? query.limit(1000) : query.range(from, to)

    const { data, error, count } = await query

    if (error) {
      console.error('Get expenses error:', error)
      return { success: false as const, error: 'تعذر جلب المصروفات' }
    }

    let branches: ExpenseBranch[] = []
    let branchSummaries: ExpenseBranchSummary[] = []

    if (isSuperAdmin) {
      const { data: branchRows } = await admin
        .from('branches')
        .select('id, name')
        .eq('is_active', true)
        .order('created_at', { ascending: true })
      branches = (branchRows || []) as ExpenseBranch[]

      let summaryQuery = admin
        .from('expenses')
        .select('branch_id, amount')
      if (unassignedOnly) summaryQuery = summaryQuery.is('branch_id', null)
      else if (selectedBranchId) summaryQuery = summaryQuery.eq('branch_id', selectedBranchId)
      if (search && search.trim()) {
        const sanitized = sanitizeSearch(search)
        summaryQuery = summaryQuery.or(`title.ilike.%${sanitized}%,notes.ilike.%${sanitized}%`)
      }
      const { data: summaryRows } = await summaryQuery
      const rows = (summaryRows || []) as { branch_id: string | null; amount: number }[]
      branchSummaries = branches.map((branch) => {
        const branchExpenses = rows.filter((row) => row.branch_id === branch.id)
        return {
          branch_id: branch.id,
          branch_name: branch.name,
          count: branchExpenses.length,
          total_amount: branchExpenses.reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
        }
      })
      const unassigned = rows.filter((row) => !row.branch_id)
      if (unassigned.length > 0) {
        branchSummaries.push({
          branch_id: null,
          branch_name: 'بدون فرع',
          count: unassigned.length,
          total_amount: unassigned.reduce((sum, row) => sum + (Number(row.amount) || 0), 0),
        })
      }
    }

    const expenses = ((data || []) as unknown as (ExpenseRecord & { branch?: { id: string; name: string } | null })[]).map((expense) => ({
      ...expense,
      branch_name: expense.branch?.name || null,
    })) as ExpenseRecord[]

    return {
      success: true as const,
      data: expenses,
      branches,
      branchSummaries,
      pagination: loadAllSuperAdmin
        ? null
        : {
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

export async function getExpense(id: string) {
  const user = await requireAuth()
  if (!user.permissions.includes('expenses:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const branchId = branchScope(user)

  try {
    const supabase = await createClient()
    let query = supabase
      .from('expenses')
      .select('*')
      .eq('id', id)
    if (branchId) query = query.eq('branch_id', branchId)
    const { data, error } = await query.single()

    if (error || !data) {
      return { success: false as const, error: 'المصروف غير موجود' }
    }

    return { success: true as const, data }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function createExpense(input: ExpenseInput) {
  const user = await requireAuth()
  if (!user.permissions.includes('expenses:create')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  try {
    const validated = ExpenseSchema.parse(input)
    const supabase = await createClient()
    const userBranchId = branchScope(user)
    let targetBranchId = userBranchId

    if (user.role_name === 'super_admin') {
      targetBranchId = validated.branch_id || null
      if (!targetBranchId) {
        return { success: false as const, error: 'حدد الفرع أولاً' }
      }
      const { data: branch } = await supabase
        .from('branches')
        .select('id')
        .eq('id', targetBranchId)
        .eq('is_active', true)
        .maybeSingle()
      if (!branch) return { success: false as const, error: 'الفرع غير موجود' }
    }

    const { data, error } = await supabase
      .from('expenses')
      .insert({
        title: validated.title.trim(),
        amount: validated.amount,
        expense_date: validated.expense_date,
        notes: validated.notes || null,
        created_by: user.auth_user_id,
        branch_id: targetBranchId,
      })
      .select()
      .single()

    if (error) {
      console.error('Create expense error:', error)
      return { success: false as const, error: 'تعذر إنشاء المصروف' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'expense_created',
      resourceType: 'expenses',
      resourceId: data.id,
      newValues: { title: data.title, amount: data.amount, branch_id: data.branch_id },
      branchId: data.branch_id,
    })

    return { success: true as const, data }
  } catch (err) {
    return { success: false as const, error: sanitizeError(err) }
  }
}

export async function updateExpense(id: string, input: Partial<ExpenseInput>) {
  const user = await requireAuth()
  if (!user.permissions.includes('expenses:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  try {
    const supabase = await createClient()

    let existingQuery = supabase
      .from('expenses')
      .select('id')
      .eq('id', id)
    const branchId = branchScope(user)
    if (branchId) existingQuery = existingQuery.eq('branch_id', branchId)
    const { data: existing } = await existingQuery.maybeSingle()

    if (!existing) {
      return { success: false as const, error: 'المصروف غير موجود' }
    }

    const updateData: Record<string, unknown> = {}
    if (input.title !== undefined) updateData.title = input.title.trim()
    if (input.amount !== undefined) updateData.amount = input.amount
    if (input.expense_date !== undefined) updateData.expense_date = input.expense_date
    if (input.notes !== undefined) updateData.notes = input.notes || null
    if (input.branch_id !== undefined && user.role_name === 'super_admin') {
      if (!input.branch_id) return { success: false as const, error: 'حدد الفرع' }
      const { data: branch } = await supabase
        .from('branches')
        .select('id')
        .eq('id', input.branch_id)
        .eq('is_active', true)
        .maybeSingle()
      if (!branch) return { success: false as const, error: 'الفرع غير موجود' }
      updateData.branch_id = input.branch_id
    }

    if (Object.keys(updateData).length === 0) {
      return { success: false as const, error: 'لا توجد تغييرات للحفظ' }
    }

    const { data, error } = await supabase
      .from('expenses')
      .update(updateData)
      .eq('id', id)
      .select()
      .single()

    if (error) {
      console.error('Update expense error:', error)
      return { success: false as const, error: 'تعذر تحديث المصروف' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'expense_updated',
      resourceType: 'expenses',
      resourceId: id,
      branchId: typeof updateData.branch_id === 'string' ? updateData.branch_id : branchId,
    })

    return { success: true as const, data }
  } catch (err) {
    return { success: false as const, error: sanitizeError(err) }
  }
}

export async function deleteExpense(id: string) {
  const user = await requireAuth()
  if (!user.permissions.includes('expenses:delete')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  try {
    const supabase = await createClient()

    let existingQuery = supabase
      .from('expenses')
      .select('id, title')
      .eq('id', id)
    const branchId = branchScope(user)
    if (branchId) existingQuery = existingQuery.eq('branch_id', branchId)
    const { data: existing } = await existingQuery.maybeSingle()

    if (!existing) {
      return { success: false as const, error: 'المصروف غير موجود' }
    }

    // PostgREST answers `error = null` when RLS silently filters every row,
    // so ask for the deleted rows: only a real row count proves the deletion
    // (and only then may we log the audit entry below).
    const { data: deleted, error } = await supabase
      .from('expenses')
      .delete()
      .eq('id', id)
      .select('id')

    if (error) {
      console.error('Delete expense error:', error)
      return { success: false as const, error: 'تعذر حذف المصروف' }
    }

    if (!deleted || deleted.length === 0) {
      console.error('Delete expense: 0 rows removed (RLS or missing row)', { id })
      return { success: false as const, error: 'لم يتم حذف المصروف، تحقق من صلاحيتك للحذف' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'expense_deleted',
      resourceType: 'expenses',
      resourceId: id,
      oldValues: { title: existing.title },
    })

    return { success: true as const }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}
