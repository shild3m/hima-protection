import dynamic from 'next/dynamic'
import { requireAuth, getSupabaseAdmin } from '@/lib/auth'
import { getRoleDisplayName } from '@/lib/role-display'
import QuickActions from '@/components/admin/QuickActions'
import DashboardHero from '@/components/admin/DashboardHero'
import DashboardAlerts from '@/components/admin/DashboardAlerts'
import DashboardFinance from '@/components/admin/DashboardFinance'
import DashboardRefresh from '@/components/admin/DashboardRefresh'
import WorkshopStatusCard from '@/components/admin/WorkshopStatusCard'
import BranchInventoryCard from '@/components/admin/BranchInventoryCard'
import TodayBookings from '@/components/admin/TodayBookings'
import {
  getDashboardKPIs,
  getRecentActivity,
  getSalesExpensesChartData,
  getBookingsChartData,
  getServicesChartData,
  getDealerPerformanceData,
  getInventoryChartData,
  getDashboardBookings,
} from '@/app/actions/dashboard'

const DashboardCharts = dynamic(() => import('@/components/admin/DashboardCharts'), {
  loading: () => <div className="animate-pulse bg-[#E7E8EA] rounded-2xl h-80" />,
})
const RecentActivity = dynamic(() => import('@/components/admin/RecentActivity'), {
  loading: () => <div className="animate-pulse bg-[#E7E8EA] rounded-2xl h-64" />,
})

export default async function AdminDashboardPage() {
  const user = await requireAuth()
  const perms = user.permissions
  const can = (perm: string) => perms.includes(perm)

  // Same default range as DashboardCharts (last 30 days), computed on the
  // server so the first paint already has data.
  const to = new Date().toISOString().split('T')[0]
  const from = new Date(Date.now() - 30 * 86400000).toISOString().split('T')[0]

  // Each chart action enforces its own permission with requirePermission(),
  // which redirects. Only prefetch what the user is actually allowed to see.
  const [kpisRes, activityRes, bookingsRes, salesExpensesRes, bookingsChartRes, servicesChartRes, dealerRes, inventoryRes] =
    await Promise.all([
      getDashboardKPIs(),
      getRecentActivity(8),
      can('bookings:read') ? getDashboardBookings() : null,
      can('invoices:read') && can('expenses:read') ? getSalesExpensesChartData(from, to) : null,
      can('bookings:read') ? getBookingsChartData(from, to) : null,
      can('bookings:read') ? getServicesChartData(from, to) : null,
      can('dealers:read') ? getDealerPerformanceData() : null,
      can('materials:read') ? getInventoryChartData() : null,
    ])

  const initialBundle = {
    salesExpenses: salesExpensesRes?.success ? salesExpensesRes.data! : null,
    bookings: bookingsChartRes?.success ? bookingsChartRes.data! : null,
    services: servicesChartRes?.success ? servicesChartRes.data! : null,
    dealerPerf: dealerRes?.success ? dealerRes.data! : null,
    inventory: inventoryRes?.success ? inventoryRes.data! : null,
  }

  const branchResult = user.branch_id
    ? await getSupabaseAdmin().from('branches').select('name').eq('id', user.branch_id).maybeSingle()
    : null
  const branchName = branchResult?.data?.name || 'كل الفروع'
  const roleDisplayName = await getRoleDisplayName(user.role_name)
  const kpis = kpisRes.success && kpisRes.data ? kpisRes.data : null

  return (
    <div className="space-y-6">
      <DashboardHero
        userName={user.name}
        roleDisplayName={roleDisplayName}
        branchName={branchName}
        kpis={kpis}
        canCreateBooking={can('bookings:create')}
        canViewBookings={can('bookings:read')}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <QuickActions permissions={perms} />
        <DashboardRefresh />
      </div>

      <DashboardAlerts kpis={kpis} permissions={perms} />

      {can('bookings:read') && <WorkshopStatusCard />}

      {can('materials:read') && <BranchInventoryCard />}

      {can('bookings:read') && (
        <TodayBookings
          canCreate={can('bookings:create')}
          canView={can('bookings:read')}
          initialData={bookingsRes?.success ? bookingsRes.data : undefined}
        />
      )}

      <DashboardFinance kpis={kpis} permissions={perms} />

      <DashboardCharts permissions={perms} initialBundle={initialBundle} />

      <RecentActivity
        initialData={activityRes.success ? activityRes.data : undefined}
        canViewAudit={can('audit_logs:read')}
      />
    </div>
  )
}
