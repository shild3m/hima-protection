import { requireAuth, getSupabaseAdmin } from '@/lib/auth'
import { getUnreadCount } from '@/app/actions/notifications'
import { redirect } from 'next/navigation'
import { getRoleDisplayName } from '@/lib/role-display'
import AdminSidebar from '@/components/admin/AdminSidebar'
import NotificationDropdown from '@/components/admin/NotificationDropdown'
import GlobalSearch from '@/components/admin/GlobalSearch'
import AdminProviders from '@/components/admin/AdminProviders'
import ForcePasswordChange from '@/components/ForcePasswordChange'

export const metadata = {
  title: 'لوحة التحكم',
  robots: { index: false, follow: false },
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireAuth()

  if (user.role_name === 'dealer') {
    redirect('/partner')
  }

  // Rendered on the server (in parallel with the page below) so the bell badge
  // does not cost an extra client round trip after hydration. User-specific —
  // never cached.
  const unreadResult = user.permissions.includes('notifications:read')
    ? await getUnreadCount()
    : null

  const branchResult = user.branch_id
    ? await getSupabaseAdmin().from('branches').select('name').eq('id', user.branch_id).maybeSingle()
    : null
  const branchName = branchResult?.data?.name || 'كل الفروع'

  // Arabic role name: the stored display name first, else the built-in label.
  const roleDisplayName = await getRoleDisplayName(user.role_name)

  return (
    <AdminProviders serverUser={user}>
      <ForcePasswordChange />
      <div className="min-h-screen bg-[#F7F7F5] flex" dir="rtl">
        <AdminSidebar
          userName={user.name}
          email={user.email}
          roleName={roleDisplayName}
          branchName={branchName}
          permissions={user.permissions}
        />
        <main className="flex-1 min-w-0 mr-0 lg:mr-64 min-h-screen admin-main">
          <div className="sticky top-0 z-30 bg-white/80 backdrop-blur-sm border-b border-[#E7E8EA] pl-16 pr-4 md:pl-16 md:pr-6 lg:px-8 py-3 flex items-center justify-between">
            <GlobalSearch permissions={user.permissions} />
            <NotificationDropdown initialUnreadCount={unreadResult?.success ? unreadResult.count : undefined} />
          </div>
          <div className="p-4 md:p-6 lg:p-8">
            {children}
          </div>
        </main>
      </div>
    </AdminProviders>
  )
}
