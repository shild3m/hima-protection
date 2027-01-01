import AdminPageGuard from '@/components/admin/AdminPageGuard'
import AccountingManager from '@/components/admin/AccountingManager'
import { requireAuth } from '@/lib/auth'
import { getAccountingOverview } from '@/app/actions/accounting'
import { getBranches, type BranchRow } from '@/app/actions/branches'
import { getCurrentPeriod } from '@/lib/accounting/period'
import type { AccountingOverviewResult } from '@/lib/accounting/types'

export default async function AdminAccountingPage() {
  const user = await requireAuth()
  const canRead = user.permissions.includes('accounting:read')
  const period = getCurrentPeriod('month')

  const [overview, branches] = await Promise.all([
    canRead && period ? getAccountingOverview({ periodType: 'month', periodKey: period.key }) : null,
    getBranches(),
  ])

  return (
    <AdminPageGuard resource="accounting" action="read">
      <AccountingManager
        initialOverview={overview?.success ? (overview.data as AccountingOverviewResult) : undefined}
        initialBranches={branches.success ? (branches.data as BranchRow[]) : []}
        canClose={user.permissions.includes('accounting:close')}
        canReopen={user.permissions.includes('accounting:reopen')}
        canReport={user.permissions.includes('accounting:reports')}
        isSuperAdmin={user.role_name === 'super_admin'}
      />
    </AdminPageGuard>
  )
}
