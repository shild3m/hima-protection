import { getSupabaseAdmin } from '@/lib/auth'

export interface AuditLogEntry {
  userId: string | null
  action: string
  resourceType: string
  resourceId: string | null
  newValues?: Record<string, unknown>
  oldValues?: Record<string, unknown>
  branchId?: string | null
}

export async function logAudit(entry: AuditLogEntry): Promise<void> {
  try {
    const admin = getSupabaseAdmin()
    let branchId = entry.branchId ?? null

    if (branchId === null && entry.userId) {
      // Callers pass either staff.id or auth_user_id depending on the action.
      const { data: staff } = await admin
        .from('staff')
        .select('branch_id')
        .or(`id.eq.${entry.userId},user_id.eq.${entry.userId}`)
        .maybeSingle()
      branchId = staff?.branch_id ?? null
    }

    const { error } = await admin
      .from('audit_logs')
      .insert({
        user_id: entry.userId,
        action: entry.action,
        resource_type: entry.resourceType,
        resource_id: entry.resourceId,
        old_values: entry.oldValues || null,
        new_values: entry.newValues || null,
        branch_id: branchId,
      })

    if (error) {
      console.error('Audit log error:', error)
    }
  } catch (err) {
    console.error('Audit log exception:', err)
  }
}
