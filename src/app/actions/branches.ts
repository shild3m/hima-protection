'use server'

import { requireAuth, getSupabaseAdmin } from '@/lib/auth'

export interface BranchRow {
  id: string
  name: string
  code: string
  maps_url: string | null
  is_active: boolean
}

export async function getBranches() {
  try {
    await requireAuth()
    const admin = getSupabaseAdmin()
    const { data, error } = await admin
      .from('branches')
      .select('id, name, code, maps_url, is_active')
      .order('name')
    if (error) return { success: false as const, error: 'تعذر جلب الفروع' }
    return { success: true as const, data: (data || []) as BranchRow[] }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}

export async function getPublicBranches() {
  try {
    const admin = getSupabaseAdmin()
    const { data, error } = await admin
      .from('branches')
      .select('id, name, maps_url')
      .eq('is_active', true)
      .order('name')
    if (error) return { success: false as const, error: 'تعذر جلب الفروع' }
    return {
      success: true as const,
      data: (data || []) as Array<{ id: string; name: string; maps_url: string | null }>,
    }
  } catch {
    return { success: false as const, error: 'حدث خطأ غير متوقع' }
  }
}
