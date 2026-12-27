import { NextResponse, type NextRequest } from 'next/server'
import { readSessionCookie, isSessionCookieFresh } from '@/lib/session-cookie'
import { getSiteStatus } from '@/lib/site-status'

// Sync check: is there a session cookie whose JWT is present and not expired?
// This avoids a network round-trip to Supabase on every request. The layout's
// requireAuth()/getCurrentUser() remains the authoritative verification.
function hasFreshSessionCookie(request: NextRequest): boolean {
  const cookies = request.cookies.getAll()
  return isSessionCookieFresh(readSessionCookie(cookies))
}

/**
 * Maintenance mode: every visitor is sent to /maintenance. Exceptions:
 *  - the maintenance page itself and the staff login (so you can get in)
 *  - /api/* (webhooks/callbacks must keep working)
 *  - anyone with a fresh session cookie (staff are already authenticated)
 * The flag lives in `settings.site_status` with a short module cache, so the
 * change takes up to ~15s to reach every instance.
 */
function isExemptFromMaintenance(pathname: string): boolean {
  if (pathname === '/maintenance' || pathname.startsWith('/maintenance/')) return true
  if (pathname === '/staff-login' || pathname.startsWith('/staff-login/')) return true
  if (pathname === '/partner-login' || pathname.startsWith('/partner-login/')) return true
  if (pathname.startsWith('/api/')) return true
  return false
}

export async function updateSession(request: NextRequest) {
  try {
    const pathname = request.nextUrl.pathname

    if (pathname.startsWith('/_next') ||
        pathname.startsWith('/static') ||
        pathname.match(/\.(ico|png|jpg|jpeg|svg|css|js)$/)) {
      return NextResponse.next({ request })
    }

    if (!isExemptFromMaintenance(pathname)) {
      try {
        const site = await getSiteStatus()
        if (site.maintenanceMode && !hasFreshSessionCookie(request)) {
          return NextResponse.redirect(new URL('/maintenance', request.url))
        }
      } catch (e) {
        // Fail open: a settings read error must never lock the site down.
        console.error('Maintenance check error for', pathname, e)
      }
    }

    const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/')
    const isCrmRoute = pathname === '/crm' || pathname.startsWith('/crm/')
    const isDealerRoute = pathname === '/dealer' || pathname.startsWith('/dealer/')
    const isPartnerRoute = pathname === '/partner' || pathname.startsWith('/partner/')

    if ((isAdminRoute || isCrmRoute || isDealerRoute) && pathname !== '/staff-login') {
      if (!hasFreshSessionCookie(request)) {
        return NextResponse.redirect(new URL('/staff-login', request.url))
      }
    }

    if (isPartnerRoute && !hasFreshSessionCookie(request)) {
      return NextResponse.redirect(new URL('/partner-login', request.url))
    }

    return NextResponse.next({ request })
  } catch (e) {
    console.error('Middleware auth error for path:', request.nextUrl.pathname, e)
    const pathname = request.nextUrl.pathname
    const isAdminRoute = pathname === '/admin' || pathname.startsWith('/admin/')
    const isCrmRoute = pathname === '/crm' || pathname.startsWith('/crm/')
    const isDealerRoute = pathname === '/dealer' || pathname.startsWith('/dealer/')
    const isPartnerRoute = pathname === '/partner' || pathname.startsWith('/partner/')
    if (isPartnerRoute) {
      return NextResponse.redirect(new URL('/partner-login', request.url))
    }
    if (isAdminRoute || isCrmRoute || isDealerRoute) {
      return NextResponse.redirect(new URL('/staff-login', request.url))
    }
    return NextResponse.next({ request })
  }
}