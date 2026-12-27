/** Shared branch-scoping helpers for server actions. */

export const NO_BRANCH = '00000000-0000-0000-0000-000000000000'

export interface BranchActor {
  role_name: string
  branch_id: string | null
}

/**
 * Returns the branch to filter by for a non-super_admin caller.
 * `null` means the caller is super_admin and sees all branches.
 * A non-super_admin without a branch gets an impossible UUID so no rows leak.
 */
export function branchScope(user: BranchActor | null | undefined): string | null {
  if (!user) return null
  return user.role_name === 'super_admin' ? null : (user.branch_id ?? NO_BRANCH)
}
