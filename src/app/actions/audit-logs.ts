'use server'

import { requirePermission, getSupabaseAdmin } from '@/lib/auth'
import { branchScope } from '@/lib/branch'

export type AuditKind = 'create' | 'update' | 'delete' | 'status' | 'financial' | 'auth' | 'other'

const KIND_PATTERNS: Record<Exclude<AuditKind, 'other'>, string[]> = {
  create: ['%create%', '%_created%'],
  update: ['%update%', '%_updated%'],
  delete: ['%delete%', '%_deleted%'],
  status: ['%status%', '%toggle%', '%activated%', '%deactivated%', '%restore%'],
  financial: ['%payment%', '%invoice%', '%commission%', '%refund%', '%export%'],
  auth: ['%password%', '%permission%', '%login%'],
}

export async function getAuditLogs(
  search?: string,
  page = 1,
  pageSize = 20,
  kind?: AuditKind | ''
) {
  try {
    const user = await requirePermission('audit_logs', 'read')
    const admin = getSupabaseAdmin()
    const branchId = branchScope(user)
    let query = admin
      .from('audit_logs')
      .select('id, user_id, branch_id, action, resource_type, resource_id, ip_address, old_values, new_values, created_at', { count: 'exact' })
    if (branchId) query = query.eq('branch_id', branchId)

    if (kind && kind !== 'other') {
      const patterns = KIND_PATTERNS[kind]
      query = query.or(patterns.map((p) => `action.ilike.${p}`).join(','))
    } else if (kind === 'other') {
      const all = Object.values(KIND_PATTERNS).flat()
      for (const p of all) query = query.not('action', 'ilike', p)
    }

    if (search && search.trim()) {
      const sanitized = search.trim().replace(/[%_.,()]/g, '')
      if (sanitized) {
        query = query.or(`action.ilike.%${sanitized}%,resource_type.ilike.%${sanitized}%,resource_id.ilike.%${sanitized}%`)
      }
    }

    const from = (page - 1) * pageSize
    const { data, count, error } = await query
      .order('created_at', { ascending: false })
      .range(from, from + pageSize - 1)

    if (error) {
      console.error('Get audit logs error:', error)
      return { success: false, error: 'تعذر جلب سجلات التدقيق' }
    }

    const rows = data || []
    const userIds = Array.from(new Set(rows.map((r) => r.user_id).filter(Boolean)))

    const nameById: Record<string, string> = {}
    if (userIds.length > 0) {
      const [byStaffId, byAuthId] = await Promise.all([
        admin
          .from('staff')
          .select('id, user_id, full_name, email')
          .in('id', userIds),
        admin
          .from('staff')
          .select('id, user_id, full_name, email')
          .in('user_id', userIds),
      ])
      const staffRows = [...(byStaffId.data || []), ...(byAuthId.data || [])]
      for (const s of staffRows) {
        const displayName = s.full_name || s.email || s.id
        nameById[s.id] = displayName
        if (s.user_id) nameById[s.user_id] = displayName
      }
    }

    const materialIds = new Set<string>()
    const collectMaterialIds = (value: unknown) => {
      if (!value || typeof value !== 'object') return
      if (Array.isArray(value)) {
        value.forEach(collectMaterialIds)
        return
      }
      for (const [key, nested] of Object.entries(value)) {
        if (key === 'material_id' && typeof nested === 'string') materialIds.add(nested)
        collectMaterialIds(nested)
      }
    }
    for (const row of rows) {
      collectMaterialIds(row.old_values)
      collectMaterialIds(row.new_values)
    }

    const materialNames: Record<string, string> = {}
    if (materialIds.size > 0) {
      const { data: materialRows } = await admin
        .from('materials')
        .select('id, name')
        .in('id', Array.from(materialIds))
      for (const material of materialRows || []) materialNames[material.id] = material.name
    }

    const branchIds = new Set<string>()
    const branchIdsByRow = rows.map((row) => {
      const ids = new Set<string>()
      const addBranchId = (value: unknown) => {
        if (typeof value === 'string' && value.trim()) ids.add(value.trim())
      }
      addBranchId(row.branch_id)
      const collectBranchIds = (value: unknown) => {
        if (!value || typeof value !== 'object') return
        if (Array.isArray(value)) {
          value.forEach(collectBranchIds)
          return
        }
        for (const [key, nested] of Object.entries(value)) {
          if (key === 'branch_id') addBranchId(nested)
          collectBranchIds(nested)
        }
      }
      collectBranchIds(row.old_values)
      collectBranchIds(row.new_values)
      ids.forEach((id) => branchIds.add(id))
      return ids
    })

    const branchNames: Record<string, string> = {}
    const permittedBranchIds = branchId
      ? Array.from(branchIds).filter((id) => id === branchId)
      : Array.from(branchIds)
    if (permittedBranchIds.length > 0) {
      let branchQuery = admin
        .from('branches')
        .select('id, name')
        .in('id', permittedBranchIds)
      if (branchId) branchQuery = branchQuery.eq('id', branchId)
      const { data: branchRows, error: branchError } = await branchQuery
      if (branchError) console.error('Get audit log branches error:', branchError)
      for (const branch of branchRows || []) {
        if (typeof branch.name === 'string' && branch.name.trim()) {
          branchNames[branch.id] = branch.name.trim()
        }
      }
    }

    const branchIdFromValues = (values: Record<string, unknown> | null) => {
      const value = values?.branch_id
      return typeof value === 'string' && value.trim() ? value.trim() : null
    }
    const enriched = rows.map((r, index) => {
      const rowBranchId = typeof r.branch_id === 'string' && r.branch_id.trim() ? r.branch_id.trim() : null
      const resolvedBranchId = rowBranchId
        ?? branchIdFromValues(r.new_values)
        ?? branchIdFromValues(r.old_values)
        ?? r.branch_id
      const branchNamesForRow: Record<string, string> = {}
      for (const id of branchIdsByRow[index]) {
        if (branchNames[id]) branchNamesForRow[id] = branchNames[id]
      }
      if (typeof resolvedBranchId === 'string' && branchNames[resolvedBranchId]) {
        branchNamesForRow[resolvedBranchId] = branchNames[resolvedBranchId]
      }
      return {
        ...r,
        user_name: nameById[r.user_id] || null,
        material_names: materialNames,
        branch_id: resolvedBranchId,
        branch_name: typeof resolvedBranchId === 'string' ? branchNames[resolvedBranchId] || null : null,
        branch_names: branchNamesForRow,
      }
    })

    return {
      success: true,
      data: enriched,
      pagination: { page, pageSize, total: count || 0, totalPages: Math.ceil((count || 0) / pageSize) },
    }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}
