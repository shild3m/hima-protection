import AdminPageGuard from '@/components/admin/AdminPageGuard'
import StaffManager from '@/components/admin/UsersManager'
import { requireAuth } from '@/lib/auth'
import { getStaff } from '@/app/actions/staff'
import { getBranches } from '@/app/actions/branches'

export default async function AdminUsersPage() {
  const user = await requireAuth()

  const canRead = user.permissions.includes('staff:read')
  const [staffResult, branchesResult] = await Promise.all([
    canRead ? getStaff(undefined, 1) : Promise.resolve(null),
    getBranches(),
  ])

  return (
    <AdminPageGuard resource="staff" action="read">
      <StaffManager
        initialStaff={staffResult?.success ? staffResult.data : undefined}
        initialTotal={staffResult?.success ? staffResult.pagination?.total : undefined}
        initialBranches={branchesResult.success ? branchesResult.data.map(b => ({ id: b.id, name: b.name })) : undefined}
        currentRole={user.role_name}
        currentBranchId={user.branch_id}
        currentStaffId={user.staff_id}
      />
    </AdminPageGuard>
  )
}
