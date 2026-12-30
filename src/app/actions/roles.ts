'use server'

import { requireAuth, requirePermission, getSupabaseAdmin, invalidateUserCache } from '@/lib/auth'
import { logAudit } from '@/lib/audit'
import { getRoleDisplayNameMap, saveRoleDisplayName } from '@/lib/role-display'
import { z } from 'zod'

const RoleSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'اسم الدور يجب أن يكون حرفين على الأقل')
    .max(50, 'اسم الدور طويل جداً')
    .regex(/^[a-z0-9_]+$/, 'اسم الدور يجب أن يكون حروف إنجليزية، ويمكن استخدام الأرقام والشرطة السفلية، بدون مسافات'),
  display_name: z
    .string()
    .trim()
    .min(2, 'الاسم الظاهر في النظام يجب أن يكون حرفين على الأقل')
    .max(60, 'الاسم الظاهر طويل جداً'),
  description: z.string().trim().max(200, 'الوصف طويل جداً').optional().nullable(),
})

const RolePermissionsSchema = z.object({
  roleId: z.string().uuid('معرف الدور غير صحيح'),
  permissionIds: z.array(z.string().uuid()).max(200, 'عدد الصلاحيات غير صحيح'),
})

async function ensureSuperAdmin() {
  const user = await requireAuth()
  if (user.role_name !== 'super_admin') {
    throw new Error('غير مصرح، الصلاحيات غير كافية')
  }
  return user
}

/** True when another role already uses this display name (case-insensitive). */
function isDisplayNameTaken(
  map: Record<string, string>,
  displayName: string,
  exceptRoleName?: string,
): boolean {
  const target = displayName.trim().toLowerCase()
  return Object.entries(map).some(
    ([roleName, label]) => roleName !== exceptRoleName && label.trim().toLowerCase() === target,
  )
}

type RoleListRow = {
  id: string
  name: string
  display_name?: string | null
  description: string | null
  created_at: string
}

export async function getRoles() {
  try {
    await requirePermission('roles', 'manage')
    const admin = getSupabaseAdmin()
    const { data, error } = await admin
      .from('roles')
      .select('id, name, description, created_at')
      .order('name')

    if (error) return { success: false as const, error: 'تعذر جلب الأدوار' }

    // The Arabic display name lives in system_settings (no schema change).
    const displayNames = await getRoleDisplayNameMap()
    const rows: RoleListRow[] = (data || []).map((role) => ({
      ...(role as { id: string; name: string; description: string | null; created_at: string }),
      display_name: displayNames[role.name] || null,
    }))

    return { success: true as const, data: rows }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function getRolePermissions(roleId: string) {
  try {
    await requirePermission('roles', 'manage')
    const admin = getSupabaseAdmin()
    const { data, error } = await admin
      .from('role_permissions')
      .select('id, permissions!inner(id, resource, action)')
      .eq('role_id', roleId)
    if (error) return { success: false as const, error: 'تعذر جلب صلاحيات الدور' }
    return { success: true as const, data: data || [] }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function getAllPermissions() {
  try {
    await requirePermission('roles', 'manage')
    const admin = getSupabaseAdmin()
    const { data, error } = await admin
      .from('permissions')
      .select('id, resource, action')
      .order('resource')
      .order('action')
    if (error) return { success: false as const, error: 'تعذر جلب الصلاحيات' }
    return { success: true as const, data: data || [] }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function getStaffCountByRole() {
  try {
    await requirePermission('roles', 'manage')
    const admin = getSupabaseAdmin()
    const { data, error } = await admin
      .from('staff')
      .select('role_id')
    if (error) return { success: false as const, error: 'تعذر جلب عدد الموظفين' }
    const counts: Record<string, number> = {}
    for (const s of data || []) {
      counts[s.role_id] = (counts[s.role_id] || 0) + 1
    }
    return { success: true as const, data: counts }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function createRole(input: { name: string; display_name: string; description?: string | null }) {
  try {
    const user = await ensureSuperAdmin()
    const parsed = RoleSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false as const, error: parsed.error.issues[0].message }
    }

    const admin = getSupabaseAdmin()
    const displayNames = await getRoleDisplayNameMap()
    if (isDisplayNameTaken(displayNames, parsed.data.display_name)) {
      return { success: false as const, error: 'الاسم الظاهر مستخدم لدور آخر' }
    }

    const { data, error } = await admin
      .from('roles')
      .insert({
        name: parsed.data.name,
        description: parsed.data.description || null,
      })
      .select('id, name, description, created_at')
      .single()

    if (error) {
      return {
        success: false as const,
        error: error.code === '23505' ? 'الاسم التقني مستخدم لدور آخر' : 'تعذر إنشاء الدور',
      }
    }

    const saved = await saveRoleDisplayName(parsed.data.name, parsed.data.display_name, user.auth_user_id)
    if (!saved.success) {
      // Keep the role list consistent: undo the new role if its Arabic name
      // could not be stored.
      await admin.from('roles').delete().eq('id', data.id)
      return { success: false as const, error: 'تعذر حفظ الاسم الظاهر للدور' }
    }

    const created = { ...data, display_name: parsed.data.display_name }

    await logAudit({
      userId: user.auth_user_id,
      action: 'create',
      resourceType: 'roles',
      resourceId: data.id,
      newValues: { name: created.name, display_name: created.display_name, description: created.description },
    })

    return { success: true as const, data: created }
  } catch (e) {
    return { success: false as const, error: e instanceof Error ? e.message : 'حدث خطأ غير متوقع' }
  }
}

export async function updateRole(id: string, input: { name: string; display_name: string; description?: string | null }) {
  try {
    const user = await ensureSuperAdmin()
    const parsed = RoleSchema.safeParse(input)
    if (!parsed.success) {
      return { success: false as const, error: parsed.error.issues[0].message }
    }

    const admin = getSupabaseAdmin()
    const { data: current } = await admin
      .from('roles')
      .select('id, name')
      .eq('id', id)
      .single()

    if (!current) return { success: false as const, error: 'الدور غير موجود' }
    if (current.name === 'super_admin' && parsed.data.name !== 'super_admin') {
      return { success: false as const, error: 'لا يمكن تغيير اسم دور مدير النظام' }
    }

    const displayNames = await getRoleDisplayNameMap()
    if (isDisplayNameTaken(displayNames, parsed.data.display_name, current.name)) {
      return { success: false as const, error: 'الاسم الظاهر مستخدم لدور آخر' }
    }

    const { data, error } = await admin
      .from('roles')
      .update({
        name: parsed.data.name,
        description: parsed.data.description || null,
      })
      .eq('id', id)
      .select('id, name, description, created_at')
      .single()

    if (error) {
      return {
        success: false as const,
        error: error.code === '23505' ? 'الاسم التقني مستخدم لدور آخر' : 'تعذر تحديث الدور',
      }
    }

    // Keep the Arabic name in sync, including when the technical name changed.
    if (current.name !== parsed.data.name) {
      await saveRoleDisplayName(current.name, null, user.auth_user_id)
    }
    const saved = await saveRoleDisplayName(parsed.data.name, parsed.data.display_name, user.auth_user_id)
    if (!saved.success) {
      return { success: false as const, error: 'تعذر حفظ الاسم الظاهر للدور' }
    }

    const updated = { ...data, display_name: parsed.data.display_name }

    await logAudit({
      userId: user.auth_user_id,
      action: 'update',
      resourceType: 'roles',
      resourceId: id,
      newValues: { name: updated.name, display_name: updated.display_name, description: updated.description },
    })

    return { success: true as const, data: updated }
  } catch (e) {
    return { success: false as const, error: e instanceof Error ? e.message : 'حدث خطأ غير متوقع' }
  }
}

export async function setRolePermissions(roleId: string, permissionIds: string[]) {
  try {
    const user = await ensureSuperAdmin()
    const parsed = RolePermissionsSchema.safeParse({ roleId, permissionIds })
    if (!parsed.success) {
      return { success: false as const, error: parsed.error.issues[0].message }
    }

    const admin = getSupabaseAdmin()

    const { data: role } = await admin
      .from('roles')
      .select('id, name')
      .eq('id', roleId)
      .single()
    if (!role) return { success: false as const, error: 'الدور غير موجود' }

    const uniqueIds = Array.from(new Set(parsed.data.permissionIds))

    const { data: validPerms, error: permsError } = await admin
      .from('permissions')
      .select('id, resource, action')
      .in('id', uniqueIds.length > 0 ? uniqueIds : ['00000000-0000-0000-0000-000000000000'])
    if (permsError) return { success: false as const, error: 'تعذر التحقق من الصلاحيات' }

    const validById = new Map((validPerms || []).map((p) => [p.id, p]))
    if (uniqueIds.some((id) => !validById.has(id))) {
      return { success: false as const, error: 'بعض الصلاحيات غير صحيحة' }
    }

    // roles:manage is only for super_admin. Protect it in both directions.
    const rolesManage = (validPerms || []).find(
      (p) => p.resource === 'roles' && p.action === 'manage'
    )
    if (rolesManage) {
      if (role.name === 'super_admin' && !uniqueIds.includes(rolesManage.id)) {
        uniqueIds.push(rolesManage.id)
      }
      if (role.name !== 'super_admin') {
        const idx = uniqueIds.indexOf(rolesManage.id)
        if (idx >= 0) uniqueIds.splice(idx, 1)
      }
    }

    const { data: oldRows } = await admin
      .from('role_permissions')
      .select('permissions!inner(resource, action)')
      .eq('role_id', roleId)
    const oldKeys = (oldRows || [])
      .map((row: any) => `${row.permissions?.resource}:${row.permissions?.action}`)
      .sort()

    const { data: staffRows } = await admin
      .from('staff')
      .select('user_id')
      .eq('role_id', roleId)

    const { error: deleteError } = await admin
      .from('role_permissions')
      .delete()
      .eq('role_id', roleId)
    if (deleteError) return { success: false as const, error: 'تعذر حفظ الصلاحيات' }

    if (uniqueIds.length > 0) {
      const { error: insertError } = await admin
        .from('role_permissions')
        .insert(uniqueIds.map((permission_id) => ({ role_id: roleId, permission_id })))
      if (insertError) {
        return { success: false as const, error: 'تعذر حفظ الصلاحيات' }
      }
    }

    for (const row of staffRows || []) {
      if (row.user_id) invalidateUserCache(row.user_id)
    }

    const newKeys = uniqueIds
      .map((id) => {
        const p = validById.get(id)
        return p ? `${p.resource}:${p.action}` : ''
      })
      .filter(Boolean)
      .sort()

    await logAudit({
      userId: user.auth_user_id,
      action: 'update_permissions',
      resourceType: 'roles',
      resourceId: roleId,
      oldValues: { permissions: oldKeys },
      newValues: { permissions: newKeys },
    })

    return { success: true as const, count: newKeys.length }
  } catch (e) {
    return { success: false as const, error: e instanceof Error ? e.message : 'حدث خطأ غير متوقع' }
  }
}

export async function deleteRole(id: string) {
  try {
    const user = await ensureSuperAdmin()
    const admin = getSupabaseAdmin()

    const { data: role } = await admin
      .from('roles')
      .select('id, name')
      .eq('id', id)
      .single()
    if (!role) return { success: false as const, error: 'الدور غير موجود' }
    if (role.name === 'super_admin') {
      return { success: false as const, error: 'لا يمكن حذف دور مدير النظام' }
    }

    const { count } = await admin
      .from('staff')
      .select('id', { count: 'exact', head: true })
      .eq('role_id', id)
    if ((count || 0) > 0) {
      return { success: false as const, error: 'لا يمكن حذف دور يستخدمه موظفون حالياً' }
    }

    await admin.from('role_permissions').delete().eq('role_id', id)
    const { error } = await admin.from('roles').delete().eq('id', id)
    if (error) return { success: false as const, error: 'تعذر حذف الدور' }

    await saveRoleDisplayName(role.name, null, user.auth_user_id)

    await logAudit({
      userId: user.auth_user_id,
      action: 'delete',
      resourceType: 'roles',
      resourceId: id,
      oldValues: { name: role.name },
    })

    return { success: true as const }
  } catch (e) {
    return { success: false as const, error: e instanceof Error ? e.message : 'حدث خطأ غير متوقع' }
  }
}
