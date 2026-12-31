'use server'

import { createClient } from '@/utils/supabase/server'
import { requireAuth, getSupabaseAdmin } from '@/lib/auth'
import { updateTag } from 'next/cache'
import { CACHE_TAGS } from '@/lib/data-cache'
import { branchScope } from '@/lib/branch'
import { z } from 'zod'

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

const AdjustmentSchema = z.object({
  material_id: z.string().uuid('معرف المادة غير صحيح'),
  quantity: z.number().positive('الكمية يجب أن تكون أكبر من صفر'),
  direction: z.enum(['in', 'out'], { message: 'الاتجاه يجب أن يكون صادر أو وارد' }),
  deduct_reason: z.enum(['internal_expense', 'inventory_correction']).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
})

export async function getStockMovements(
  materialId?: string,
  type?: string,
  page?: number,
  pageSize?: number,
) {
  const user = await requireAuth()
  if (!user.permissions.includes('inventory:read')) {
    return { success: false as const, error: 'ليس لديك صلاحية لعرض حركات المخزون' }
  }

  const currentPage = validatePage(page)
  const size = validatePageSize(pageSize)
  const from = (currentPage - 1) * size
  const to = from + size - 1
  const branchId = branchScope(user)

  try {
    const supabase = await createClient()
    let query = supabase
      .from('inventory_transactions')
      .select('*, material:materials(id, name, sku, unit, current_stock)', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to)

    if (branchId) query = query.eq('branch_id', branchId)

    if (materialId) {
      query = query.eq('material_id', materialId)
    }

    if (type && type !== 'all') {
      if (type === 'in') {
        query = query.gt('quantity', 0)
      } else if (type === 'out') {
        query = query.lt('quantity', 0)
      } else if (type === 'damage') {
        // Waste / employee mistakes are recorded as a stock-out with a
        // "[مواد تالفة]" prefix in the notes (recordWaste).
        query = query.lt('quantity', 0).ilike('notes', '%مواد تالفة%')
      } else if (type === 'usage') {
        // Materials consumed for a customer's service (record_inventory_usage).
        query = query.eq('type', 'usage')
      } else {
        query = query.eq('type', type)
      }
    }

    const { data, error, count } = await query

    if (error) {
      console.error('Get stock movements error:', error)
      return { success: false as const, error: 'تعذر عرض حركات المخزون، يرجى المحاولة مرة أخرى' }
    }

    // The embedded material carries the shared total; show the branch balance.
    if (branchId && data && data.length) {
      const ids = Array.from(new Set(data.map((r: { material_id?: string }) => r.material_id).filter(Boolean)))
      if (ids.length) {
        const { data: stocks } = await supabase
          .from('material_stocks')
          .select('material_id, current_stock')
          .eq('branch_id', branchId)
          .in('material_id', ids as string[])
        const map = new Map((stocks || []).map(s => [s.material_id, s.current_stock]))
        for (const row of data as { material_id: string; material?: { current_stock: number } | null }[]) {
          if (row.material && map.has(row.material_id)) row.material.current_stock = map.get(row.material_id)!
        }
      }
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
    return { success: false as const, error: 'حدث خطأ غير متوقع، يرجى المحاولة مرة أخرى' }
  }
}

export async function getLatestStockMovements() {
  const user = await requireAuth()
  if (!user.permissions.includes('inventory:read')) {
    return { success: false as const, error: 'ليس لديك صلاحية لعرض حركات المخزون' }
  }

  try {
    const supabase = await createClient()
    let query = supabase
      .from('inventory_transactions')
      .select('id, material_id, quantity, type, notes, created_at')
      .order('created_at', { ascending: false })
      .limit(1000)

    const branchId = branchScope(user)
    if (branchId) query = query.eq('branch_id', branchId)

    const { data, error } = await query

    if (error) {
      console.error('Get latest stock movements error:', error)
      return { success: false as const, error: 'تعذر عرض حركات المخزون، يرجى المحاولة مرة أخرى' }
    }

    // PostgREST has no DISTINCT ON, so keep the first (newest) row per material
    // from a bounded recent window. The per-material history stays authoritative.
    const latest: Record<string, {
      id: string
      material_id: string
      quantity: number
      type: string
      notes: string | null
      created_at: string
    }> = {}
    for (const row of data || []) {
      if (!latest[row.material_id]) latest[row.material_id] = row
    }

    return { success: true as const, data: latest }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع، يرجى المحاولة مرة أخرى' }
  }
}

export async function adjustStock(input: z.infer<typeof AdjustmentSchema>) {
  const user = await requireAuth()
  if (!user.permissions.includes('inventory:adjust')) {
    return { success: false as const, error: 'ليس لديك صلاحية لتعديل المخزون' }
  }

  try {
    const validated = AdjustmentSchema.parse(input)
    const supabase = await createClient()

    const idempotencyKey = `adj_${validated.material_id}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
    let adjustmentNotes = validated.notes || null
    if (validated.direction === 'out') {
      const prefix = validated.deduct_reason === 'internal_expense' ? '[مصروف داخلي]' : '[تصحيح مخزون]'
      adjustmentNotes = validated.notes ? `${prefix} ${validated.notes}` : prefix
    }

    const { data: result, error: rpcError } = await supabase.rpc('record_stock_adjustment', {
      p_material_id: validated.material_id,
      p_quantity: validated.quantity,
      p_direction: validated.direction,
      p_notes: adjustmentNotes,
      p_idempotency_key: idempotencyKey,
    })

    if (rpcError) {
      console.error('Adjust stock RPC error:', rpcError)
      const msg = rpcError.message || ''
      if (msg.toLowerCase().includes('insufficient stock')) {
        const m = msg.match(/available:\s*([0-9.]+)\s*of\s*(.+)/i)
        if (m) {
          const name = m[2].trim()
          return { success: false as const, error: `المخزون غير كافي، المتاح حالياً ${m[1]} من ${name}` }
        }
        return { success: false as const, error: 'المخزون غير كافي لإتمام هذه العملية' }
      }
      return { success: false as const, error: 'تعذر تعديل المخزون، يرجى المحاولة مرة أخرى' }
    }

    if (!result || !result.success) {
      let msg = result?.error || 'تعذر تعديل المخزون، يرجى المحاولة مرة أخرى'
      if (typeof msg === 'string' && msg.toLowerCase().includes('insufficient stock')) {
        const m = msg.match(/available:\s*([0-9.]+)\s*of\s*(.+)/i)
        if (m) msg = `المخزون غير كافي، المتاح حالياً ${m[1]} من ${m[2].trim()}`
        else msg = 'المخزون غير كافي لإتمام هذه العملية'
      }
      return { success: false as const, error: msg }
    }

    updateTag(CACHE_TAGS.materials)

    return { success: true as const, data: result }
  } catch (err) {
    if (err instanceof z.ZodError) {
      return { success: false as const, error: err.issues[0]?.message || 'تحقق من صحة البيانات المدخلة' }
    }
    return { success: false as const, error: 'حدث خطأ غير متوقع، يرجى المحاولة مرة أخرى' }
  }
}

export async function getInventorySummary() {
  const user = await requireAuth()
  if (!user.permissions.includes('inventory:read')) {
    return { success: false as const, error: 'ليس لديك صلاحية لعرض حركات المخزون' }
  }

  const branchId = branchScope(user)

  try {
    const supabase = await createClient()

    const [matRes, stockRes] = await Promise.all([
      supabase
        .from('materials')
        .select('id, name, sku, unit, current_stock, min_stock, max_stock, cost_per_unit, is_active')
        .order('name', { ascending: true }),
      branchId
        ? supabase
            .from('material_stocks')
            .select('material_id, current_stock')
            .eq('branch_id', branchId)
        : Promise.resolve({ data: [] as { material_id: string; current_stock: number }[] }),
    ])

    const { data: materials, error } = matRes

    if (error) {
      return { success: false as const, error: 'تعذر عرض ملخص المخزون، يرجى المحاولة مرة أخرى' }
    }

    // Branch callers see their own balance; super_admin keeps the shared total.
    const balances = new Map(
      ((stockRes.data as { material_id: string; current_stock: number }[]) || []).map(s => [
        s.material_id,
        s.current_stock,
      ])
    )
    const rows = (materials || []).map(m => ({
      ...m,
      current_stock: branchId ? (balances.get(m.id) ?? 0) : m.current_stock,
    }))

    const active = rows.filter(m => m.is_active)
    const totalMaterials = active.length
    const lowStock = active.filter(m => m.current_stock <= m.min_stock).length
    const outOfStock = active.filter(m => m.current_stock === 0).length
    const totalValue = active.reduce((sum, m) => sum + (m.current_stock * m.cost_per_unit), 0)

    return {
      success: true as const,
      data: {
        totalMaterials,
        lowStock,
        outOfStock,
        materials: active,
      },
    }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع، يرجى المحاولة مرة أخرى' }
  }
}

export async function getInventoryAvailability() {
  const user = await requireAuth()
  if (!user.permissions.includes('inventory:read')) {
    return { success: false as const, error: 'ليس لديك صلاحية لعرض المخزون' }
  }

  try {
    const supabase = await createClient()
    const admin = getSupabaseAdmin()
    const branchId = branchScope(user)

    if (user.role_name === 'super_admin') {
      const [{ data: allMaterials, error: allError }, { data: branches, error: branchesError }] = await Promise.all([
        supabase.rpc('get_inventory_availability', { p_branch_id: null }),
        admin
          .from('branches')
          .select('id, name, is_active')
          .eq('is_active', true)
          .order('created_at', { ascending: true }),
      ])

      if (allError || branchesError) {
        console.error('Get inventory availability error:', allError || branchesError)
        return { success: false as const, error: 'تعذر عرض توفر المخزون' }
      }

      const branchList = (branches || []) as { id: string; name: string }[]
      const branchResults = await Promise.all(branchList.map((branch) =>
        supabase.rpc('get_inventory_availability', { p_branch_id: branch.id })
      ))
      const failedBranch = branchResults.find((result) => result.error)
      if (failedBranch?.error) {
        console.error('Get branch inventory availability error:', failedBranch.error)
        return { success: false as const, error: 'تعذر عرض مخزون الفروع' }
      }

      const branchStocksByMaterial = new Map<string, {
        branch_id: string
        branch_name: string
        current_stock: number
        reserved_stock: number
        available_stock: number
      }[]>()

      branchList.forEach((branch, index) => {
        const rows = (branchResults[index].data || []) as {
          id: string
          current_stock: number
          reserved_stock: number
          available_stock: number
        }[]
        for (const row of rows) {
          const current = branchStocksByMaterial.get(row.id) || []
          current.push({
            branch_id: branch.id,
            branch_name: branch.name,
            current_stock: Number(row.current_stock) || 0,
            reserved_stock: Number(row.reserved_stock) || 0,
            available_stock: Number(row.available_stock) || 0,
          })
          branchStocksByMaterial.set(row.id, current)
        }
      })

      const data = ((allMaterials || []) as { id: string }[]).map((material) => ({
        ...material,
        branch_stocks: branchStocksByMaterial.get(material.id) || [],
      }))

      return { success: true as const, data, branches: branchList }
    }

    const { data, error } = await supabase.rpc('get_inventory_availability', {
      p_branch_id: branchId,
    })

    if (error) {
      console.error('Get inventory availability error:', error)
      return { success: false as const, error: 'تعذر عرض توفر المخزون' }
    }

    return { success: true as const, data: data || [] }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

const WasteSchema = z.object({
  material_id: z.string().uuid('معرف المادة غير صحيح'),
  quantity: z.number().positive('الكمية يجب أن تكون أكبر من صفر'),
  notes: z.string().min(1, 'سبب الهدر مطلوب').max(1000),
})

export async function recordWaste(input: z.infer<typeof WasteSchema>) {
  const user = await requireAuth()
  // Standalone "مواد تالفة" permission, or full adjust permission.
  if (!user.permissions.includes('inventory:adjust') && !user.permissions.includes('inventory:waste')) {
    return { success: false as const, error: 'ليس لديك صلاحية للقيام بهذه العملية' }
  }

  try {
    const validated = WasteSchema.parse(input)
    const supabase = await createClient()

    const idempotencyKey = `waste_${validated.material_id}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`

    const { data: result, error: rpcError } = await supabase.rpc('record_stock_adjustment', {
      p_material_id: validated.material_id,
      p_quantity: validated.quantity,
      p_direction: 'out',
      p_notes: `[مواد تالفة] ${validated.notes}`,
      p_idempotency_key: idempotencyKey,
    })

    if (rpcError) {
      console.error('Record waste RPC error:', rpcError)
      let msg = rpcError.message || ''
      if (msg.toLowerCase().includes('insufficient stock')) {
        const m = msg.match(/available:\s*([0-9.]+)\s*of\s*(.+)/i)
        if (m) msg = `المخزون غير كافي، المتاح ${m[1]} من ${m[2].trim()}`
        else msg = msg.replace(/Insufficient stock\. Available:/i, 'المخزون غير كافي، المتاح:')
      }
      return { success: false as const, error: msg || 'لا يمكن تسجيل الهدر بسبب نقص المخزون' }
    }

    if (!result || !result.success) {
      let msg = result?.error || 'لا يمكن تسجيل الهدر بسبب نقص المخزون'
      if (typeof msg === 'string' && msg.toLowerCase().includes('insufficient stock')) {
        const m = msg.match(/available:\s*([0-9.]+)\s*of\s*(.+)/i)
        if (m) msg = `المخزون غير كافي، المتاح ${m[1]} من ${m[2].trim()}`
        else msg = msg.replace(/Insufficient stock\. Available:/i, 'المخزون غير كافي، المتاح:')
      }
      return { success: false as const, error: msg }
    }

    updateTag(CACHE_TAGS.materials)

    return { success: true as const, data: result }
  } catch (err) {
    if (err instanceof z.ZodError) {
      return { success: false as const, error: err.issues[0]?.message || 'بيانات غير صحيحة' }
    }
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

const ReturnSchema = z.object({
  material_id: z.string().uuid('معرف المادة غير صحيح'),
  quantity: z.number().positive('الكمية يجب أن تكون أكبر من صفر'),
  notes: z.string().max(1000).optional().nullable(),
})

export async function recordReturn(input: z.infer<typeof ReturnSchema>) {
  const user = await requireAuth()
  if (!user.permissions.includes('inventory:adjust')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  try {
    const validated = ReturnSchema.parse(input)
    const supabase = await createClient()

    const idempotencyKey = `return_${validated.material_id}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`

    const { data: result, error: rpcError } = await supabase.rpc('record_stock_adjustment', {
      p_material_id: validated.material_id,
      p_quantity: validated.quantity,
      p_direction: 'in',
      p_notes: validated.notes ? `[إرجاع] ${validated.notes}` : '[إرجاع]',
      p_idempotency_key: idempotencyKey,
    })

    if (rpcError) {
      console.error('Record return RPC error:', rpcError)
      let msg = rpcError.message || ''
      if (msg.toLowerCase().includes('insufficient stock')) {
        const m = msg.match(/available:\s*([0-9.]+)\s*of\s*(.+)/i)
        if (m) msg = `المخزون غير كافي، المتاح ${m[1]} ${m[2].trim()}`
        else msg = msg.replace(/Insufficient stock\. Available:/i, 'المخزون غير كافي. المتاح:')
      }
      return { success: false as const, error: msg || 'تعذر تسجيل الإرجاع' }
    }

    if (!result || !result.success) {
      let msg = result?.error || 'تعذر تسجيل الإرجاع'
      if (typeof msg === 'string' && msg.toLowerCase().includes('insufficient stock')) {
        const m = msg.match(/available:\s*([0-9.]+)\s*of\s*(.+)/i)
        if (m) msg = `المخزون غير كافي، المتاح ${m[1]} ${m[2].trim()}`
        else msg = msg.replace(/Insufficient stock\. Available:/i, 'المخزون غير كافي. المتاح:')
      }
      return { success: false as const, error: msg }
    }

    updateTag(CACHE_TAGS.materials)

    return { success: true as const, data: result }
  } catch (err) {
    if (err instanceof z.ZodError) {
      return { success: false as const, error: err.issues[0]?.message || 'بيانات غير صحيحة' }
    }
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

const UsageSchema = z.object({
  material_id: z.string().uuid('معرف المادة غير صحيح'),
  quantity: z.number().positive('الكمية يجب أن تكون أكبر من صفر'),
  booking_id: z.string().uuid().optional().nullable(),
  service_id: z.string().uuid().optional().nullable(),
  vehicle_id: z.string().uuid().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
})

export async function recordUsage(input: z.infer<typeof UsageSchema>) {
  const user = await requireAuth()
  if (!user.permissions.includes('inventory:usage')) {
    return { success: false as const, error: 'غير مصرح' }
  }

  try {
    const validated = UsageSchema.parse(input)
    const supabase = await createClient()

    const idempotencyKey = `usage_${validated.material_id}_${validated.booking_id || 'manual'}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`

    const { data: result, error: rpcError } = await supabase.rpc('record_inventory_usage', {
      p_material_id: validated.material_id,
      p_quantity: validated.quantity,
      p_booking_id: validated.booking_id || null,
      p_service_id: validated.service_id || null,
      p_vehicle_id: validated.vehicle_id || null,
      p_notes: validated.notes || null,
      p_idempotency_key: idempotencyKey,
    })

    if (rpcError) {
      console.error('Record usage RPC error:', rpcError)
      let msg = rpcError.message || ''
      if (msg.toLowerCase().includes('insufficient stock')) {
        const m = msg.match(/available:\s*([0-9.]+)\s*of\s*(.+)/i)
        if (m) msg = `المخزون غير كافي، المتاح حالياً ${m[1]} من ${m[2].trim()}`
        else msg = 'المخزون غير كافي لإتمام عملية تسجيل الاستهلاك'
      }
      return { success: false as const, error: msg || 'المخزون غير كافي لإتمام عملية تسجيل الاستهلاك' }
    }

    if (!result || !result.success) {
      let msg = result?.error || 'المخزون غير كافي لإتمام عملية تسجيل الاستهلاك'
      if (typeof msg === 'string' && msg.toLowerCase().includes('insufficient stock')) {
        const m = msg.match(/available:\s*([0-9.]+)\s*of\s*(.+)/i)
        if (m) msg = `المخزون غير كافي، المتاح حالياً ${m[1]} من ${m[2].trim()}`
        else msg = 'المخزون غير كافي لإتمام عملية تسجيل الاستهلاك'
      }
      return { success: false as const, error: msg }
    }

    updateTag(CACHE_TAGS.materials)

    return { success: true as const, data: result }
  } catch (err) {
    if (err instanceof z.ZodError) {
      return { success: false as const, error: err.issues[0]?.message || 'تحقق من صحة البيانات المدخلة' }
    }
    return { success: false as const, error: 'حدث خطأ غير متوقع، يرجى المحاولة مرة أخرى' }
  }
}
