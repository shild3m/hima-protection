import { createClient } from '@/utils/supabase/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { readSessionCookie } from '@/lib/session-cookie'
import type { CurrentUser } from '@/types/rbac'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

const userCache = new Map<string, { user: CurrentUser; ts: number }>()
const CACHE_TTL = 30000

function getCacheKey(user_id: string, tokenFp?: string): string {
  return tokenFp ? `cu_${user_id}_${tokenFp}` : `cu_${user_id}`
}

export function invalidateUserCache(userId: string) {
  // Drop every cache entry belonging to this user (any token fingerprint)
  for (const key of userCache.keys()) {
    if (key === `cu_${userId}` || key.startsWith(`cu_${userId}_`)) userCache.delete(key)
  }
}

function getCachedUser(user_id: string | null, tokenFp?: string): CurrentUser | null {
  if (!user_id) return null
  const entry = userCache.get(getCacheKey(user_id, tokenFp))
  if (entry && Date.now() - entry.ts < CACHE_TTL) return entry.user
  userCache.delete(getCacheKey(user_id, tokenFp))
  return null
}

function setCachedUser(user_id: string, user: CurrentUser, tokenFp?: string) {
  userCache.set(getCacheKey(user_id, tokenFp), { user, ts: Date.now() })
}

// Return the session JWT's { sub, tokenFp } so the cache is scoped to the real,
// current token. On a fresh token the fingerprint changes => cache miss => the
// token is authoritatively verified by auth.getUser() before being cached.
// The cookie is read in the @supabase/ssr format (base64-*/chunked JSON) via
// the shared parser; an expired token returns null so stale sessions always
// fall through to the authoritative auth.getUser() check.
async function readSessionFromCookie(): Promise<{ sub: string; tokenFp: string } | null> {
  try {
    const store = await cookies()
    const info = readSessionCookie(store.getAll())
    if (!info) return null
    if (info.expMs !== null && info.expMs <= Date.now()) return null
    return { sub: info.sub, tokenFp: info.tokenFp }
  } catch {
    return null
  }
}

export function getSupabaseAdmin() {
  return createAdminClient(supabaseUrl, supabaseServiceKey)
}

export async function getSessionUser() {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    return user
  } catch {
    return null
  }
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  // Fast path: cache hit using cookie-derived session scoped to the current token.
  const session = await readSessionFromCookie()
  const cachedById = getCachedUser(session?.sub ?? null, session?.tokenFp)
  if (cachedById) return cachedById

  const admin = getSupabaseAdmin()

  // Warm the role/permission lookup while the token is still being verified.
  // The row is fetched by the cookie's `sub`, but it is only ever USED when
  // auth.getUser() confirms the same id below - an unverified cookie can never
  // grant access, it only removes one round trip from the cold path.
  const staffSelect = 'id, email, full_name, user_id, role_id, role, is_active, branch_id, roles(role_permissions(permissions(resource, action)))'
  const prefetchedStaff = session?.sub
    ? admin.from('staff').select(staffSelect).eq('user_id', session.sub).maybeSingle()
    : null

  const sessionUser = await getSessionUser()
  if (!sessionUser?.id) return null

  const cached = getCachedUser(sessionUser.id, session?.tokenFp)
  if (cached) return cached

  const { data: staff } = prefetchedStaff && session?.sub === sessionUser.id
    ? await prefetchedStaff
    : await admin
      .from('staff')
      .select(staffSelect)
      .eq('user_id', sessionUser.id)
      .maybeSingle()

  if (staff) {
    if (staff.is_active === false) return null

    let permissions: string[] = []
    const rolePerms = (staff.roles as { role_permissions?: { permissions?: { resource: string; action: string } }[] } | null)?.role_permissions
    if (rolePerms) {
      permissions = rolePerms.map(
        (rp) => `${rp.permissions?.resource}:${rp.permissions?.action}`
      )
    }

    const result: CurrentUser = {
      auth_user_id: sessionUser.id,
      email: staff.email,
      staff_id: staff.id,
      name: staff.full_name || staff.email,
      role_id: staff.role_id || '',
      role_name: staff.role,
      branch_id: staff.branch_id || null,
      permissions,
      is_active: true,
      user: { id: sessionUser.id, email: sessionUser.email! },
    }
    setCachedUser(sessionUser.id, result, session?.tokenFp)
    return result
  }

  // Dealer fallback: dealer row + dealer role in one parallel batch.
  const [dealerRes, dealerRoleRes] = await Promise.all([
    admin
      .from('dealers')
      .select('id, email, user_id, is_active, status')
      .eq('user_id', sessionUser.id)
      .maybeSingle(),
    admin
      .from('roles')
      .select('id, role_permissions(permissions(resource, action))')
      .eq('name', 'dealer')
      .maybeSingle(),
  ])

  const dealer = dealerRes.data
  if (dealer && dealer.is_active && dealer.status === 'active') {
    const dealerRole = dealerRoleRes.data

    const dealerRoleId = dealerRole?.id
    let permissions: string[] = []
    const dealerPerms = dealerRole?.role_permissions as unknown as { permissions?: { resource: string; action: string } }[] | undefined
    if (dealerPerms) {
      permissions = dealerPerms.map(
        (rp) => `${rp.permissions?.resource}:${rp.permissions?.action}`
      )
    }

    const result: CurrentUser = {
      auth_user_id: sessionUser.id,
      email: dealer.email || sessionUser.email!,
      staff_id: dealer.id,
      name: dealer.email || sessionUser.email!,
      role_id: dealerRoleId || '',
      role_name: 'dealer',
      branch_id: null,
      permissions,
      is_active: true,
      user: { id: sessionUser.id, email: sessionUser.email! },
    }
    setCachedUser(sessionUser.id, result, session?.tokenFp)
    return result
  }

  return null
}

export async function requireAuth(): Promise<CurrentUser> {
  const currentUser = await getCurrentUser()
  if (!currentUser) {
    redirect('/staff-login')
  }
  return currentUser
}

export async function requirePermission(resource: string, action: string) {
  const user = await requireAuth()
  const perm = `${resource}:${action}`
  if (!user.permissions.includes(perm)) {
    redirect('/admin/unauthorized')
  }
  return user
}

export async function requireAdmin(): Promise<{ user: CurrentUser; role: string } | import('next/server').NextResponse> {
  const currentUser = await getCurrentUser()
  if (!currentUser) {
    const { NextResponse } = await import('next/server')
    return NextResponse.json({ error: 'غير مصرح' }, { status: 401 })
  }
  if (currentUser.role_name !== 'super_admin' && currentUser.role_name !== 'admin') {
    const { NextResponse } = await import('next/server')
    return NextResponse.json({ error: 'غير مصرح، الصلاحيات غير كافية' }, { status: 403 })
  }
  return { user: currentUser, role: currentUser.role_name }
}
