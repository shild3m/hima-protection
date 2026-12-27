'use server'

import { z } from 'zod'
import { updateTag } from 'next/cache'
import { createClient } from '@/utils/supabase/server'
import { requireAuth } from '@/lib/auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { logAudit } from '@/lib/audit'
import { branchScope } from '@/lib/branch'
import {
  CACHE_TAGS,
  getMaterialOptionsCached,
  getMaterialsPageCached,
} from '@/lib/data-cache'

const PAGE_SIZE = 20
const MAX_PAGE_SIZE = 50

function sanitizeError(error: unknown): string {
  if (error instanceof z.ZodError) {
    return error.issues[0]?.message || 'بيانات غير صحيحة'
  }
  return 'حدث خطأ غير متوقع'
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

const UNITS = ['meter', 'liter', 'ml', 'piece', 'roll', 'box', 'bottle'] as const

const MaterialSchema = z.object({
  name: z.string().min(1, 'اسم المادة مطلوب').max(200),
  sku: z.string().min(1, 'رمز المادة مطلوب').max(100),
  unit: z.enum(UNITS, { message: 'الوحدة غير صحيحة' }),
  min_stock: z.number().min(0, 'الحد الأدنى يجب أن يكون 0 على الأقل').default(0),
  max_stock: z.number().min(0).optional().nullable(),
  cost_per_unit: z.number().min(0, 'التكلفة يجب أن تكون 0 على الأقل').default(0),
  notes: z.string().max(1000).optional().nullable(),
})

const MaterialUpdateSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  sku: z.string().min(1).max(100).optional(),
  unit: z.enum(UNITS).optional(),
  min_stock: z.number().min(0).optional(),
  max_stock: z.number().min(0).optional().nullable(),
  cost_per_unit: z.number().min(0).optional(),
  notes: z.string().max(1000).optional().nullable(),
})

type MaterialInput = z.infer<typeof MaterialSchema>

export async function getMaterials(
  search?: string,
  page?: number,
  pageSize?: number,
) {
  const user = await requireAuth()
  if (!user.permissions.includes('materials:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const currentPage = validatePage(page)
  const size = validatePageSize(pageSize)
  const from = (currentPage - 1) * size
  const to = from + size - 1

  try {
    const res = await getMaterialsPageCached(search?.trim() || '', from, to, branchScope(user))

    if (!res.ok) {
      return { success: false as const, error: res.error }
    }

    return {
      success: true as const,
      data: res.data,
      pagination: {
        page: currentPage,
        pageSize: size,
        total: res.count,
        totalPages: Math.ceil(res.count / size),
      },
    }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

/**
 * Lightweight active-material list for dropdowns. Returns every active material
 * (up to 1000) instead of one page, and is cached org-wide.
 */
export async function getMaterialOptions() {
  const user = await requireAuth()
  if (!user.permissions.includes('materials:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const res = await getMaterialOptionsCached(branchScope(user))
  if (!res.ok) {
    return { success: false as const, error: res.error }
  }

  return { success: true as const, data: res.data }
}

export async function getMaterial(id: string) {
  const user = await requireAuth()
  if (!user.permissions.includes('materials:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('materials')
      .select('*')
      .eq('id', id)
      .single()

    if (error || !data) {
      return { success: false as const, error: 'المادة غير موجودة' }
    }

    // Branch callers see their own balance, not the all-branch total.
    const branchId = branchScope(user)
    if (branchId) {
      const { data: stock } = await supabase
        .from('material_stocks')
        .select('current_stock')
        .eq('material_id', id)
        .eq('branch_id', branchId)
        .maybeSingle()
      data.current_stock = stock?.current_stock ?? 0
    }

    return { success: true as const, data }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function createMaterial(input: MaterialInput) {
  const user = await requireAuth()
  if (!user.permissions.includes('materials:create')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const rl = await checkRateLimit('materials:create')
  if (!rl.ok) return { success: false as const, error: rl.error }

  try {
    const validated = MaterialSchema.parse(input)
    const supabase = await createClient()

    const { data, error } = await supabase
      .from('materials')
      .insert({
        name: validated.name,
        sku: validated.sku,
        unit: validated.unit,
        min_stock: validated.min_stock,
        max_stock: validated.max_stock || null,
        cost_per_unit: validated.cost_per_unit,
        notes: validated.notes || null,
        current_stock: 0,
      })
      .select()
      .single()

    if (error) {
      console.error('Create material error:', error)
      if (error.code === '23505') {
        return { success: false as const, error: 'رمز المادة موجود بالفعل' }
      }
      return { success: false as const, error: 'تعذر إنشاء المادة' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'material_created',
      resourceType: 'materials',
      resourceId: data.id,
      newValues: { name: validated.name, sku: validated.sku, unit: validated.unit },
    })

    updateTag(CACHE_TAGS.materials)

    return { success: true as const, data }
  } catch (err) {
    return { success: false as const, error: sanitizeError(err) }
  }
}

export async function updateMaterial(id: string, input: z.infer<typeof MaterialUpdateSchema>) {
  const user = await requireAuth()
  if (!user.permissions.includes('materials:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const rl = await checkRateLimit('materials:update')
  if (!rl.ok) return { success: false as const, error: rl.error }

  try {
    const validated = MaterialUpdateSchema.parse(input)
    const supabase = await createClient()

    const { data: existing } = await supabase
      .from('materials')
      .select('id')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return { success: false as const, error: 'المادة غير موجودة' }
    }

    const updateData: Record<string, unknown> = {}
    if (validated.name !== undefined) updateData.name = validated.name
    if (validated.sku !== undefined) updateData.sku = validated.sku
    if (validated.unit !== undefined) updateData.unit = validated.unit
    if (validated.min_stock !== undefined) updateData.min_stock = validated.min_stock
    if (validated.max_stock !== undefined) updateData.max_stock = validated.max_stock
    if (validated.cost_per_unit !== undefined) updateData.cost_per_unit = validated.cost_per_unit
    if (validated.notes !== undefined) updateData.notes = validated.notes || null

    if (Object.keys(updateData).length === 0) {
      return { success: false as const, error: 'لا توجد تغييرات للحفظ' }
    }

    const { data, error } = await supabase
      .from('materials')
      .update(updateData)
      .eq('id', id)
      .select()
      .single()

    if (error) {
      console.error('Update material error:', error)
      if (error.code === '23505') {
        return { success: false as const, error: 'رمز المادة موجود بالفعل' }
      }
      return { success: false as const, error: 'تعذر تحديث المادة' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'material_updated',
      resourceType: 'materials',
      resourceId: id,
      newValues: updateData,
    })

    updateTag(CACHE_TAGS.materials)

    return { success: true as const, data }
  } catch (err) {
    return { success: false as const, error: sanitizeError(err) }
  }
}

export async function toggleMaterialActive(id: string) {
  const user = await requireAuth()
  if (!user.permissions.includes('materials:update')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const rl = await checkRateLimit('materials:update')
  if (!rl.ok) return { success: false as const, error: rl.error }

  try {
    const supabase = await createClient()

    const { data: existing } = await supabase
      .from('materials')
      .select('id, is_active')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return { success: false as const, error: 'المادة غير موجودة' }
    }

    const { data, error } = await supabase
      .from('materials')
      .update({ is_active: !existing.is_active })
      .eq('id', id)
      .select()
      .single()

    if (error) {
      return { success: false as const, error: 'تعذر تحديث حالة المادة' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: existing.is_active ? 'material_deactivated' : 'material_activated',
      resourceType: 'materials',
      resourceId: id,
      newValues: { is_active: !existing.is_active },
    })

    updateTag(CACHE_TAGS.materials)

    return { success: true as const, data }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function deleteMaterial(id: string) {
  const user = await requireAuth()
  if (!user.permissions.includes('materials:delete')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  try {
    const supabase = await createClient()

    const { data: existing } = await supabase
      .from('materials')
      .select('id, name')
      .eq('id', id)
      .maybeSingle()

    if (!existing) {
      return { success: false as const, error: 'المادة غير موجودة' }
    }

    const { data: hasMovements } = await supabase
      .from('inventory_transactions')
      .select('id')
      .eq('material_id', id)
      .limit(1)
      .maybeSingle()

    if (hasMovements) {
      return { success: false as const, error: 'لا يمكن حذف المادة لأنها مرتبطة بحركات مخزون. استخدم التعطيل بدلاً من الحذف.' }
    }

    const { data: hasPurchaseItems } = await supabase
      .from('purchase_items')
      .select('id')
      .eq('material_id', id)
      .limit(1)
      .maybeSingle()

    if (hasPurchaseItems) {
      return { success: false as const, error: 'لا يمكن حذف المادة لأنها مرتبطة بمشتريات. استخدم التعطيل بدلاً من الحذف.' }
    }

    const { data: hasServiceMaterials } = await supabase
      .from('service_materials')
      .select('id')
      .eq('material_id', id)
      .limit(1)
      .maybeSingle()

    if (hasServiceMaterials) {
      return { success: false as const, error: 'لا يمكن حذف المادة لأنها مرتبطة بخدمات. استخدم التعطيل بدلاً من الحذف.' }
    }

    // Ask for the deleted rows: `error === null` is not enough, because a
    // missing RLS DELETE policy returns "0 rows, no error".
    const { data: deleted, error } = await supabase
      .from('materials')
      .delete()
      .eq('id', id)
      .select('id')

    if (error) {
      console.error('Delete material error:', error)
      return { success: false as const, error: 'تعذر حذف المادة' }
    }

    if (!deleted || deleted.length === 0) {
      console.error('Delete material: 0 rows removed (RLS or missing row)', { id })
      return { success: false as const, error: 'لم يتم حذف المادة، تحقق من صلاحيتك للحذف' }
    }

    await logAudit({
      userId: user.auth_user_id,
      action: 'material_deleted',
      resourceType: 'materials',
      resourceId: id,
      oldValues: { name: existing.name },
    })

    updateTag(CACHE_TAGS.materials)

    return { success: true as const }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function getLowStockMaterials() {
  const user = await requireAuth()
  if (!user.permissions.includes('materials:read')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  const branchId = branchScope(user)

  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('materials')
      .select('*')
      .eq('is_active', true)
      .order('current_stock', { ascending: true })

    if (error) {
      return { success: false as const, error: 'تعذر جلب المواد' }
    }

    let rows = data || []

    // Branch callers: swap the shared total for the branch balance.
    if (branchId) {
      const { data: stocks } = await supabase
        .from('material_stocks')
        .select('material_id, current_stock')
        .eq('branch_id', branchId)
      const balances = new Map((stocks || []).map(s => [s.material_id, s.current_stock]))
      rows = rows.map(m => ({ ...m, current_stock: balances.get(m.id) ?? 0 }))
    }

    const lowStock = rows.filter(m => m.current_stock <= m.min_stock)

    return { success: true as const, data: lowStock }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}
