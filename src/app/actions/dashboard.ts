'use server'

import { requireAuth, requirePermission, getSupabaseAdmin } from '@/lib/auth'
import { branchScope } from '@/lib/branch'
import { getLateGraceMinutes } from '@/lib/workshop-settings'

// ============================================================
// AUTHORIZATION HELPER
// ============================================================
async function resolveUser() {
  const user = await requireAuth()
  return user
}

function hasPerm(userPerms: string[], perm: string): boolean {
  return userPerms.includes(perm)
}

// ============================================================
// DATE VALIDATION
// ============================================================
function validateDateRange(from: string, to: string, maxDays = 366): { valid: boolean; error?: string } {
  const fromDate = new Date(from)
  const toDate = new Date(to)
  if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
    return { valid: false, error: 'Invalid date format' }
  }
  if (fromDate > toDate) {
    return { valid: false, error: 'from date must be before to date' }
  }
  const diffMs = toDate.getTime() - fromDate.getTime()
  if (diffMs > maxDays * 86400000) {
    return { valid: false, error: `Date range exceeds ${maxDays} days` }
  }
  return { valid: true }
}

// ============================================================
// TYPES
// ============================================================
export interface DashboardKPIs {
  bookingsToday: number
  bookingsYesterday: number
  bookingsByStatus: Record<string, number>
  newCustomers: number
  carsInService: number
  completedServices: number
  revenue: number
  revenueLastMonth: number
  pendingPayments: number
  pendingPaymentsCount: number
  totalReferrals: number
  pendingCommissions: number
  lowStock: number
  lateBookings: number
}

export interface RevenueChartData {
  labels: string[]
  values: number[]
  fullLabels?: string[]
  granularity?: 'day' | 'week' | 'month'
  daily?: {
    label: string
    fullLabel: string
    value: number
  }[]
}

export interface SalesExpensesChartData {
  labels: string[]
  fullLabels: string[]
  sales: number[]
  expenses: number[]
  daily: {
    label: string
    fullLabel: string
    sales: number
    expenses: number
  }[]
  granularity: 'day' | 'week' | 'month'
  firstBookingDate: string | null
  from: string
  to: string
}

export interface BookingsChartData {
  labels: string[]
  values: number[]
}

export interface ServicesChartData {
  labels: string[]
  values: number[]
}

export interface DealerPerformanceData {
  names: string[]
  referralCounts: number[]
  commissionAmounts: number[]
}

export interface InventoryChartData {
  names: string[]
  currentStock: number[]
  minStock: number[]
}

export interface RecentActivityItem {
  id: string
  type: 'booking' | 'payment' | 'referral' | 'customer' | 'invoice'
  title: string
  description: string
  timestamp: string
  icon: string
}

export interface DashboardBookingItem {
  id: string
  status: string
  preferred_date: string | null
  preferred_time: string | null
  created_at: string
  admin_notes?: string | null
  customer_name: string
  customer_phone: string | null
  service_name: string
  vehicle_label: string | null
}

// ============================================================
// RPC HELPER
// Attempts server-side aggregation via RPC.
// Falls back to bounded JS aggregation if RPC unavailable.
// ============================================================
async function tryRpc<T>(
  admin: ReturnType<typeof getSupabaseAdmin>,
  fnName: string,
  params: Record<string, unknown>,
  fallback: () => Promise<T>
): Promise<T> {
  try {
    const { data, error } = await admin.rpc(fnName as never, params as never)
    if (error) throw error
    return data as T
  } catch {
    return fallback()
  }
}

// ============================================================
// 1. getDashboardKPIs
// ============================================================
export async function getDashboardKPIs(): Promise<{
  success: boolean
  data?: DashboardKPIs
  error?: string
}> {
  try {
    const user = await resolveUser()
    const perms = user.permissions
    const admin = getSupabaseAdmin()
    const branchId = branchScope(user)

    const today = new Date()
    const todayStr = today.toISOString().split('T')[0]
    const yesterdayStr = new Date(today.getTime() - 86400000).toISOString().split('T')[0]
    const monthStart = new Date(today.getFullYear(), today.getMonth(), 1).toISOString()
    const lastMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1).toISOString()
    const lastMonthEnd = new Date(today.getFullYear(), today.getMonth(), 1).toISOString()
    const weekStart = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString()

    const kpis: DashboardKPIs = {
      bookingsToday: 0,
      bookingsYesterday: 0,
      bookingsByStatus: {},
      newCustomers: 0,
      carsInService: 0,
      completedServices: 0,
      revenue: 0,
      revenueLastMonth: 0,
      pendingPayments: 0,
      pendingPaymentsCount: 0,
      totalReferrals: 0,
      pendingCommissions: 0,
      lowStock: 0,
      lateBookings: 0,
    }

    const queries: Promise<void>[] = []

    // --- BOOKINGS: AGGREGATE via head:true count + status GROUP BY ---
    const scopedBookings = () => {
      let q = admin.from('bookings').select('id', { count: 'exact', head: true })
      if (branchId) q = q.eq('branch_id', branchId)
      return q
    }
    if (hasPerm(perms, 'bookings:read')) {
      queries.push(
        (async () => {
          const [todayCountResult, yesterdayCountResult, statusResult, inServiceResult, completedResult, lateResult] = await Promise.all([
            scopedBookings().gte('created_at', todayStr),
            scopedBookings().gte('created_at', yesterdayStr).lt('created_at', todayStr),
            branchId
              ? (async () => {
                  const q = admin
                    .from('bookings')
                    .select('status')
                    .gte('created_at', todayStr)
                    .lte('created_at', todayStr + 'T23:59:59.999Z')
                    .eq('branch_id', branchId)
                  const { data: statuses } = await q
                  const byStatus: Record<string, number> = {}
                  if (statuses) {
                    for (const s of statuses) {
                      byStatus[s.status] = (byStatus[s.status] || 0) + 1
                    }
                  }
                  return byStatus
                })()
              : tryRpc(
                  admin,
                  'dashboard_bookings_by_status',
                  { p_date: todayStr },
                  async () => {
                    const { data: statuses } = await admin
                      .from('bookings')
                      .select('status')
                      .gte('created_at', todayStr)
                      .lte('created_at', todayStr + 'T23:59:59.999Z')
                    const byStatus: Record<string, number> = {}
                    if (statuses) {
                      for (const s of statuses) {
                        byStatus[s.status] = (byStatus[s.status] || 0) + 1
                      }
                    }
                    return byStatus
                  }
                ),
            scopedBookings().eq('status', 'in_progress'),
            scopedBookings().eq('status', 'completed').gte('created_at', todayStr),
            scopedBookings().lt('preferred_date', todayStr).in('status', ['new', 'contacted']),
          ])

          kpis.bookingsToday = todayCountResult.count || 0
          kpis.bookingsYesterday = yesterdayCountResult.count || 0
          // The RPC returns rows like [{ status, count }]; normalise to a map.
          kpis.bookingsByStatus = Array.isArray(statusResult)
            ? statusResult.reduce<Record<string, number>>((acc, row) => {
                const key = String((row as { status?: string })?.status ?? '')
                const value = Number((row as { count?: number })?.count ?? 0)
                if (key) acc[key] = (acc[key] || 0) + value
                return acc
              }, {})
            : (statusResult as Record<string, number>) || {}
          kpis.carsInService = inServiceResult.count || 0
          kpis.completedServices = completedResult.count || 0
          kpis.lateBookings = lateResult.count || 0
        })()
      )
    }

    // --- CUSTOMERS: AGGREGATE via head:true count ---
    if (hasPerm(perms, 'customers:read')) {
      queries.push(
        (async () => {
          let q = admin
            .from('customers')
            .select('id', { count: 'exact', head: true })
            .gte('created_at', weekStart)
          if (branchId) q = q.eq('branch_id', branchId)
          const { count } = await q
          kpis.newCustomers = count || 0
        })()
      )
    }

    // --- REVENUE + PENDING: SUM via RPC, bounded fallback ---
    if (hasPerm(perms, 'invoices:read') || hasPerm(perms, 'payments:read')) {
      queries.push(
        (async () => {
          // The dashboard RPCs are SECURITY DEFINER without a branch parameter,
          // so a branch-scoped caller runs the equivalent direct query instead.
          // Revenue and pending totals are independent, run them in parallel
          // instead of two sequential round trips.
          const revenueFallback = async () => {
            let q = admin
              .from('invoices')
              .select('paid_amount')
              .in('status', ['paid', 'partially_paid'])
              .gte('updated_at', monthStart)
              .lte('updated_at', new Date().toISOString())
            if (branchId) q = q.eq('branch_id', branchId)
            const { data } = await q
            return data
              ? data.reduce((sum: number, inv: { paid_amount?: number }) => sum + (inv.paid_amount || 0), 0)
              : 0
          }
          const pendingFallback = async () => {
            let q = admin
              .from('invoices')
              .select('total, paid_amount')
              .in('status', ['issued', 'partially_paid'])
              .order('created_at', { ascending: false })
              .limit(500)
            if (branchId) q = q.eq('branch_id', branchId)
            const { data } = await q
            if (!data) return { pending_total: 0, pending_count: 0 }
            return {
              pending_total: data.reduce(
                (sum: number, inv: { total: number; paid_amount?: number }) =>
                  sum + (inv.total - (inv.paid_amount || 0)), 0
              ),
              pending_count: data.length,
            }
          }

          const [revenueResult, pendingResult] = await Promise.all([
            branchId
              ? revenueFallback()
              : tryRpc(
                  admin,
                  'dashboard_revenue_month',
                  { p_month_start: monthStart },
                  revenueFallback
                ),
            branchId
              ? pendingFallback()
              : tryRpc(admin, 'dashboard_pending_payments', {}, pendingFallback),
          ])

          kpis.revenue = Number(revenueResult) || 0

          // Same sum for the previous calendar month, used for the trend chip.
          let lastMonthQuery = admin
            .from('invoices')
            .select('paid_amount')
            .in('status', ['paid', 'partially_paid'])
            .gte('updated_at', lastMonthStart)
            .lt('updated_at', lastMonthEnd)
          if (branchId) lastMonthQuery = lastMonthQuery.eq('branch_id', branchId)
          const { data: lastMonthRows } = await lastMonthQuery
          kpis.revenueLastMonth = lastMonthRows
            ? lastMonthRows.reduce((sum: number, inv: { paid_amount?: number }) => sum + (inv.paid_amount || 0), 0)
            : 0

          if (typeof pendingResult === 'object' && pendingResult !== null) {
            const pr = pendingResult as { pending_total: number; pending_count: number }
            kpis.pendingPayments = Number(pr.pending_total) || 0
            kpis.pendingPaymentsCount = Number(pr.pending_count) || 0
          }
        })()
      )
    }

    // --- REFERRALS: AGGREGATE via head:true count ---
    if (hasPerm(perms, 'referrals:read')) {
      queries.push(
        (async () => {
          let q = admin
            .from('referrals')
            .select('id', { count: 'exact', head: true })
          if (branchId) q = q.eq('branch_id', branchId)
          const { count } = await q
          kpis.totalReferrals = count || 0
        })()
      )
    }

    // --- COMMISSIONS: SUM via RPC, bounded fallback ---
    if (hasPerm(perms, 'commissions:read')) {
      queries.push(
        (async () => {
          const commissionsFallback = async () => {
            let q = admin
              .from('commissions')
              .select('calculated_amount')
              .eq('status', 'pending')
              .limit(500)
            if (branchId) q = q.eq('branch_id', branchId)
            const { data } = await q
            return data
              ? data.reduce(
                  (sum: number, c: { calculated_amount?: number }) => sum + (c.calculated_amount || 0), 0
                )
              : 0
          }
          kpis.pendingCommissions = branchId
            ? await commissionsFallback()
            : await tryRpc(admin, 'dashboard_pending_commissions', {}, commissionsFallback)
        })()
      )
    }

    // --- LOW STOCK: AGGREGATE via RPC, bounded count fallback ---
    // The catalog is shared, but the balance checked per branch.
    if (hasPerm(perms, 'materials:read')) {
      queries.push(
        (async () => {
          kpis.lowStock = await tryRpc(
            admin,
            'dashboard_low_stock_count',
            branchId ? { p_branch_id: branchId } : {},
            async () => {
              if (branchId) {
                const [matRes, stockRes] = await Promise.all([
                  admin
                    .from('materials')
                    .select('id, min_stock')
                    .eq('is_active', true),
                  admin.from('material_stocks').select('material_id, current_stock').eq('branch_id', branchId),
                ])
                const balances = new Map(
                  (stockRes.data || []).map(s => [s.material_id, s.current_stock])
                )
                return (matRes.data || []).filter(m => {
                  const stock = balances.get(m.id) ?? 0
                  return stock <= 0 || stock <= m.min_stock
                }).length
              }
              const { count } = await admin
                .from('materials')
                .select('id', { count: 'exact', head: true })
                .eq('is_active', true)
                .lte('current_stock', 0)
                .or('current_stock.lte.min_stock')
              return count || 0
            }
          )
        })()
      )
    }

    await Promise.all(queries)

    return { success: true, data: kpis }
  } catch (e) {
    const err = e as Error
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

// ============================================================
// 2. getRevenueChartData
// GROUP BY day via RPC, bounded fallback with date range
// ============================================================
export async function getRevenueChartData(
  from: string,
  to: string
): Promise<{ success: boolean; data?: RevenueChartData; error?: string }> {
  try {
    await requirePermission('invoices', 'read')

    const dv = validateDateRange(from, to)
    if (!dv.valid) return { success: false, error: dv.error }

    const admin = getSupabaseAdmin()
    const branchId = branchScope(await resolveUser())

    const revenueFallback = async () => {
      let q = admin
        .from('invoices')
        .select('paid_amount, updated_at')
        .in('status', ['paid', 'partially_paid'])
        .gte('updated_at', from)
        .lte('updated_at', to + 'T23:59:59.999Z')
      if (branchId) q = q.eq('branch_id', branchId)
      const { data } = await q

      const daily: Record<string, number> = {}
      const start = new Date(from)
      const end = new Date(to)
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        daily[d.toISOString().split('T')[0]] = 0
      }
      if (data) {
        for (const inv of data) {
          const day = inv.updated_at.split('T')[0]
          if (day in daily) {
            daily[day] += inv.paid_amount || 0
          }
        }
      }
      return Object.entries(daily).map(([day, total]) => ({ day, total }))
    }

    // The chart RPC is SECURITY DEFINER without a branch parameter, so a
    // branch-scoped caller runs the equivalent direct query instead.
    const dayMap = branchId
      ? await revenueFallback()
      : await tryRpc(admin, 'dashboard_revenue_chart', { p_from: from, p_to: to }, revenueFallback)

    const daily: Record<number, number> = {}
    const start = new Date(from)
    const end = new Date(to)
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      daily[d.getTime()] = 0
    }

    if (Array.isArray(dayMap)) {
      for (const row of dayMap) {
        const dayMs = new Date(row.day).getTime()
        if (dayMs in daily) {
          daily[dayMs] = Number(row.total) || 0
        }
      }
    }

    const entries = Object.entries(daily)
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([time, total]) => ({ date: new Date(Number(time)), total: Number(total) || 0 }))

    const arabicDay = new Intl.DateTimeFormat('ar-SA', { day: 'numeric', month: 'short', calendar: 'gregory' })
    const arabicFullDay = new Intl.DateTimeFormat('ar-SA', { day: 'numeric', month: 'long', year: 'numeric', calendar: 'gregory' })
    const arabicMonth = new Intl.DateTimeFormat('ar-SA', { month: 'long', year: 'numeric', calendar: 'gregory' })

    const labels: string[] = []
    const fullLabels: string[] = []
    const values: number[] = []
    let granularity: 'day' | 'week' | 'month' = 'day'

    if (entries.length > 60) {
      granularity = 'month'
      const months = new Map<string, { label: string; total: number }>()
      for (const entry of entries) {
        const key = `${entry.date.getFullYear()}-${entry.date.getMonth() + 1}`
        const current = months.get(key) || { label: arabicMonth.format(entry.date), total: 0 }
        current.total += entry.total
        months.set(key, current)
      }
      for (const month of months.values()) {
        labels.push(month.label)
        fullLabels.push(month.label)
        values.push(month.total)
      }
    } else if (entries.length > 14) {
      granularity = 'week'
      for (let index = 0; index < entries.length; index += 7) {
        const chunk = entries.slice(index, index + 7)
        const first = chunk[0].date
        const last = chunk[chunk.length - 1].date
        const total = chunk.reduce((sum, entry) => sum + entry.total, 0)
        labels.push(arabicDay.format(first))
        fullLabels.push(`${arabicDay.format(first)} إلى ${arabicDay.format(last)}`)
        values.push(total)
      }
    } else {
      for (const entry of entries) {
        labels.push(arabicDay.format(entry.date))
        fullLabels.push(arabicFullDay.format(entry.date))
        values.push(entry.total)
      }
    }

    const dailyDetails = entries.map((entry) => ({
      label: arabicDay.format(entry.date),
      fullLabel: arabicFullDay.format(entry.date),
      value: entry.total,
    }))

    return { success: true, data: { labels, values, fullLabels, granularity, daily: dailyDetails } }
  } catch (e) {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

// ============================================================
// 3. getSalesExpensesChartData
// Sales from live invoices, expenses from the expenses register.
// ============================================================
export async function getSalesExpensesChartData(
  from: string,
  to: string,
): Promise<{ success: boolean; data?: SalesExpensesChartData; error?: string }> {
  try {
    await requirePermission('invoices', 'read')
    await requirePermission('expenses', 'read')

    const user = await resolveUser()
    const branchId = branchScope(user)
    const admin = getSupabaseAdmin()

    let firstBookingQuery = admin
      .from('bookings')
      .select('created_at')
      .order('created_at', { ascending: true })
      .limit(1)
    if (branchId) firstBookingQuery = firstBookingQuery.eq('branch_id', branchId)
    const { data: firstBookingRows } = await firstBookingQuery
    const firstBookingDate = firstBookingRows?.[0]?.created_at
      ? firstBookingRows[0].created_at.slice(0, 10)
      : null

    const requestedFrom = from === 'first' ? (firstBookingDate || to) : from
    const actualFrom = firstBookingDate && requestedFrom < firstBookingDate
      ? firstBookingDate
      : requestedFrom
    if (firstBookingDate && to < firstBookingDate) {
      return {
        success: true,
        data: {
          labels: [],
          fullLabels: [],
          sales: [],
          expenses: [],
          daily: [],
          granularity: 'day' as const,
          firstBookingDate,
          from: firstBookingDate,
          to,
        },
      }
    }
    const dv = validateDateRange(actualFrom, to, 5000)
    if (!dv.valid) return { success: false, error: dv.error }

    let invoicesQuery = admin
      .from('invoices')
      .select('total, created_at, status')
      .in('status', ['draft', 'issued', 'partially_paid', 'paid'])
      .gte('created_at', actualFrom)
      .lte('created_at', to + 'T23:59:59.999Z')
    if (branchId) invoicesQuery = invoicesQuery.eq('branch_id', branchId)

    let expensesQuery = admin
      .from('expenses')
      .select('amount, expense_date')
      .gte('expense_date', actualFrom)
      .lte('expense_date', to)
    if (branchId) expensesQuery = expensesQuery.eq('branch_id', branchId)

    const [invoicesResult, expensesResult] = await Promise.all([invoicesQuery, expensesQuery])
    if (invoicesResult.error || expensesResult.error) {
      return { success: false, error: 'تعذر جلب بيانات المبيعات والمصاريف' }
    }

    const daily: Record<string, { sales: number; expenses: number }> = {}
    const start = new Date(actualFrom)
    const end = new Date(to)
    for (let date = new Date(start); date <= end; date.setDate(date.getDate() + 1)) {
      daily[date.toISOString().split('T')[0]] = { sales: 0, expenses: 0 }
    }

    for (const invoice of invoicesResult.data || []) {
      const day = invoice.created_at.slice(0, 10)
      if (day in daily) daily[day].sales += Number(invoice.total) || 0
    }
    for (const expense of expensesResult.data || []) {
      const day = expense.expense_date
      if (day in daily) daily[day].expenses += Number(expense.amount) || 0
    }

    const entries = Object.entries(daily)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([day, values]) => ({ date: new Date(`${day}T00:00:00`), ...values }))

    const arabicDay = new Intl.DateTimeFormat('ar-SA', { day: 'numeric', month: 'short', calendar: 'gregory' })
    const arabicFullDay = new Intl.DateTimeFormat('ar-SA', { day: 'numeric', month: 'long', year: 'numeric', calendar: 'gregory' })
    const arabicMonth = new Intl.DateTimeFormat('ar-SA', { month: 'long', year: 'numeric', calendar: 'gregory' })

    const labels: string[] = []
    const fullLabels: string[] = []
    const sales: number[] = []
    const expenses: number[] = []
    let granularity: 'day' | 'week' | 'month' = 'day'

    if (entries.length > 60) {
      granularity = 'month'
      const months = new Map<string, { label: string; sales: number; expenses: number }>()
      for (const entry of entries) {
        const key = `${entry.date.getFullYear()}-${entry.date.getMonth() + 1}`
        const current = months.get(key) || { label: arabicMonth.format(entry.date), sales: 0, expenses: 0 }
        current.sales += entry.sales
        current.expenses += entry.expenses
        months.set(key, current)
      }
      for (const month of months.values()) {
        labels.push(month.label)
        fullLabels.push(month.label)
        sales.push(month.sales)
        expenses.push(month.expenses)
      }
    } else if (entries.length > 14) {
      granularity = 'week'
      for (let index = 0; index < entries.length; index += 7) {
        const chunk = entries.slice(index, index + 7)
        const first = chunk[0].date
        const last = chunk[chunk.length - 1].date
        labels.push(arabicDay.format(first))
        fullLabels.push(`${arabicDay.format(first)} إلى ${arabicDay.format(last)}`)
        sales.push(chunk.reduce((sum, entry) => sum + entry.sales, 0))
        expenses.push(chunk.reduce((sum, entry) => sum + entry.expenses, 0))
      }
    } else {
      for (const entry of entries) {
        labels.push(arabicDay.format(entry.date))
        fullLabels.push(arabicFullDay.format(entry.date))
        sales.push(entry.sales)
        expenses.push(entry.expenses)
      }
    }

    const dailyDetails = entries.map((entry) => ({
      label: arabicDay.format(entry.date),
      fullLabel: arabicFullDay.format(entry.date),
      sales: entry.sales,
      expenses: entry.expenses,
    }))

    return {
      success: true,
      data: {
        labels,
        fullLabels,
        sales,
        expenses,
        daily: dailyDetails,
        granularity,
        firstBookingDate,
        from: actualFrom,
        to,
      },
    }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

// ============================================================
// 4. getBookingsChartData
// GROUP BY status via RPC, bounded fallback
// ============================================================
export async function getBookingsChartData(
  from: string,
  to: string
): Promise<{ success: boolean; data?: BookingsChartData; error?: string }> {
  try {
    await requirePermission('bookings', 'read')

    const dv = validateDateRange(from, to)
    if (!dv.valid) return { success: false, error: dv.error }

    const admin = getSupabaseAdmin()
    const branchId = branchScope(await resolveUser())

    const statusLabels: Record<string, string> = {
      new: 'جديد',
      contacted: 'تم التواصل',
      confirmed: 'مؤكد',
      arrived: 'وصل',
      in_progress: 'قيد التنفيذ',
      completed: 'مكتمل',
      cancelled: 'ملغي',
      no_show: 'لم يحضر',
    }

    const statusCounts = branchId
      ? await (async () => {
          const { data } = await admin
            .from('bookings')
            .select('status')
            .gte('created_at', from)
            .lte('created_at', to + 'T23:59:59.999Z')
            .eq('branch_id', branchId)
          const counts: Record<string, number> = {}
          if (data) for (const b of data) counts[b.status] = (counts[b.status] || 0) + 1
          return Object.entries(counts)
            .sort((a, b) => b[1] - a[1])
            .map(([status, count]) => ({ status, count }))
        })()
      : await tryRpc(
      admin,
      'dashboard_bookings_chart',
      { p_from: from, p_to: to },
      async () => {
        const { data } = await admin
          .from('bookings')
          .select('status')
          .gte('created_at', from)
          .lte('created_at', to + 'T23:59:59.999Z')
        const counts: Record<string, number> = {}
        if (data) {
          for (const b of data) {
            counts[b.status] = (counts[b.status] || 0) + 1
          }
        }
        return Object.entries(counts)
          .sort((a, b) => b[1] - a[1])
          .map(([status, count]) => ({ status, count }))
      }
    )

    if (Array.isArray(statusCounts)) {
      return {
        success: true,
        data: {
          labels: statusCounts.map((r: { status: string }) => statusLabels[r.status] || r.status),
          values: statusCounts.map((r: { count: number }) => Number(r.count)),
        },
      }
    }

    const counts = statusCounts as Record<string, number>
    return {
      success: true,
      data: {
        labels: Object.keys(counts).map(k => statusLabels[k] || k),
        values: Object.values(counts),
      },
    }
  } catch (e) {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

// ============================================================
// 4. getServicesChartData
// GROUP BY service via RPC, bounded fallback
// ============================================================
export async function getServicesChartData(
  from: string,
  to: string
): Promise<{ success: boolean; data?: ServicesChartData; error?: string }> {
  try {
    await requirePermission('bookings', 'read')

    const dv = validateDateRange(from, to)
    if (!dv.valid) return { success: false, error: dv.error }

    const admin = getSupabaseAdmin()
    const branchId = branchScope(await resolveUser())

    const serviceCounts = branchId
      ? await (async () => {
          const { data } = await admin
            .from('bookings')
            .select('service_id, services(name)')
            .gte('created_at', from)
            .lte('created_at', to + 'T23:59:59.999Z')
            .eq('status', 'completed')
            .eq('branch_id', branchId)
          const counts: Record<string, number> = {}
          if (data) {
            for (const b of data) {
              const svcArr = b.services as unknown as { name: string }[] | null
              const name = svcArr?.[0]?.name || 'خدمة محذوفة'
              counts[name] = (counts[name] || 0) + 1
            }
          }
          return Object.entries(counts)
            .sort((a, b) => b[1] - a[1])
            .map(([service_name, count]) => ({ service_name, count }))
        })()
      : await tryRpc(
      admin,
      'dashboard_services_chart',
      { p_from: from, p_to: to },
      async () => {
        const { data } = await admin
          .from('bookings')
          .select('service_id, services(name)')
          .gte('created_at', from)
          .lte('created_at', to + 'T23:59:59.999Z')
          .eq('status', 'completed')
        const counts: Record<string, number> = {}
        if (data) {
          for (const b of data) {
            const svcArr = b.services as unknown as { name: string }[] | null
            const name = svcArr?.[0]?.name || 'غير معروف'
            counts[name] = (counts[name] || 0) + 1
          }
        }
        return Object.entries(counts)
          .sort((a, b) => b[1] - a[1])
          .map(([name, count]) => ({ service_name: name, count }))
      }
    )

    if (Array.isArray(serviceCounts)) {
      return {
        success: true,
        data: {
          labels: serviceCounts.map((r: { service_name: string }) => r.service_name),
          values: serviceCounts.map((r: { count: number }) => Number(r.count)),
        },
      }
    }

    const counts = serviceCounts as Record<string, number>
    return { success: true, data: { labels: Object.keys(counts), values: Object.values(counts) } }
  } catch (e) {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

// ============================================================
// 5. getDealerPerformanceData
// GROUP BY dealer via RPC, bounded fallback
// ============================================================
export async function getDealerPerformanceData(): Promise<{
  success: boolean
  data?: DealerPerformanceData
  error?: string
}> {
  try {
    await requirePermission('dealers', 'read')

    const admin = getSupabaseAdmin()
    const branchId = branchScope(await resolveUser())

    // The RPC is SECURITY DEFINER without a branch parameter, so a
    // branch-scoped caller runs the equivalent direct query instead.
    const dealerFallback = async () => {
      let dealersQuery = admin
        .from('dealers')
        .select('id, business_name')
        .eq('is_active', true)
      if (branchId) dealersQuery = dealersQuery.eq('branch_id', branchId)
      const { data: dealers } = await dealersQuery.limit(10)

      if (!dealers || dealers.length === 0) {
        return { names: [], referralCounts: [], commissionAmounts: [] }
      }

      const dealerIds = dealers.map(d => d.id)

      let referralsQuery = admin.from('referrals').select('dealer_id').in('dealer_id', dealerIds)
      let commissionsQuery = admin
        .from('commissions')
        .select('dealer_id, calculated_amount')
        .in('dealer_id', dealerIds)
      if (branchId) {
        referralsQuery = referralsQuery.eq('branch_id', branchId)
        commissionsQuery = commissionsQuery.eq('branch_id', branchId)
      }
      const [refResult, commResult] = await Promise.all([referralsQuery, commissionsQuery])

      const referralCounts: Record<string, number> = {}
      const commissionSums: Record<string, number> = {}

      if (refResult.data) {
        for (const r of refResult.data) {
          referralCounts[r.dealer_id] = (referralCounts[r.dealer_id] || 0) + 1
        }
      }
      if (commResult.data) {
        for (const c of commResult.data) {
          commissionSums[c.dealer_id] = (commissionSums[c.dealer_id] || 0) + (c.calculated_amount || 0)
        }
      }

      return {
        names: dealers.map(d => d.business_name),
        referralCounts: dealers.map(d => referralCounts[d.id] || 0),
        commissionAmounts: dealers.map(d => commissionSums[d.id] || 0),
      }
    }

    const perf = branchId
      ? await dealerFallback()
      : await tryRpc(admin, 'dashboard_dealer_performance', {}, dealerFallback)

    if (perf && typeof perf === 'object' && 'names' in perf) {
      return { success: true, data: perf as DealerPerformanceData }
    }

    if (Array.isArray(perf)) {
      const arr = perf as Array<{ dealer_name: string; referral_count: number; commission_sum: number }>
      return {
        success: true,
        data: {
          names: arr.map(r => r.dealer_name),
          referralCounts: arr.map(r => Number(r.referral_count)),
          commissionAmounts: arr.map(r => Number(r.commission_sum)),
        },
      }
    }

    return { success: true, data: { names: [], referralCounts: [], commissionAmounts: [] } }
  } catch (e) {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

// ============================================================
// 6. getInventoryChartData
// BOUNDED: .limit(15), ordered by stock ascending
// ============================================================
export async function getInventoryChartData(): Promise<{
  success: boolean
  data?: InventoryChartData
  error?: string
}> {
  try {
    const user = await requirePermission('materials', 'read')
    const branchId = branchScope(user)

    const admin = getSupabaseAdmin()
    // Shared catalog, but each branch charted with its own balance.
    const { data: materials } = await admin
      .from('materials')
      .select('id, name, current_stock, min_stock')
      .eq('is_active', true)
      .order('current_stock', { ascending: true })
      .limit(15)

    if (!materials || materials.length === 0) {
      return { success: true, data: { names: [], currentStock: [], minStock: [] } }
    }

    let rows = materials

    if (branchId) {
      const { data: stocks } = await admin
        .from('material_stocks')
        .select('material_id, current_stock')
        .eq('branch_id', branchId)
      const balances = new Map((stocks || []).map(s => [s.material_id, s.current_stock]))
      rows = materials.map(m => ({ ...m, current_stock: balances.get(m.id) ?? 0 }))
      rows.sort((a, b) => a.current_stock - b.current_stock)
      rows = rows.slice(0, 15)
    }

    return {
      success: true,
      data: {
        names: rows.map(m => m.name),
        currentStock: rows.map(m => m.current_stock),
        minStock: rows.map(m => m.min_stock),
      },
    }
  } catch (e) {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

// ============================================================
// 7. getRecentActivity
// PAGINATED: each sub-query uses .limit(5), merged and sliced
// ============================================================
export async function getRecentActivity(
  limit = 10
): Promise<{ success: boolean; data?: RecentActivityItem[]; error?: string }> {
  try {
    const user = await resolveUser()
    const perms = user.permissions
    const admin = getSupabaseAdmin()
    const branchId = branchScope(user)
    const items: RecentActivityItem[] = []

    const canBookings = hasPerm(perms, 'bookings:read')
    const canPayments = hasPerm(perms, 'payments:read')
    const canReferrals = hasPerm(perms, 'referrals:read')
    const canCustomers = hasPerm(perms, 'customers:read')

    const queries: Promise<void>[] = []

    if (canBookings) {
      queries.push(
        (async () => {
          let q = admin
            .from('bookings')
            .select('id, status, created_at, customer_id, customers(full_name), vehicles(make, model)')
            .order('created_at', { ascending: false })
            .limit(5)
          if (branchId) q = q.eq('branch_id', branchId)
          const { data } = await q
          if (data) {
            for (const b of data) {
              const custArr = b.customers as unknown as { full_name: string }[] | null
              const customerName = custArr?.[0]?.full_name || 'عميل'
              const vehArr = b.vehicles as unknown as { make: string; model: string }[] | null
              const vehicleInfo = vehArr?.[0]
              const vehicleStr = vehicleInfo ? ` (${vehicleInfo.make} ${vehicleInfo.model})` : ''
              const statusMap: Record<string, string> = {
                new: 'حجز جديد',
                confirmed: 'تأكيد حجز',
                in_progress: 'جاري التنفيذ',
                completed: 'اكتمل الخدمة',
                cancelled: 'إلغاء حجز',
              }
              items.push({
                id: b.id,
                type: 'booking',
                title: statusMap[b.status] || b.status,
                description: `${customerName}${vehicleStr}`,
                timestamp: b.created_at,
                icon: 'calendar',
              })
            }
          }
        })()
      )
    }

    if (canPayments) {
      queries.push(
        (async () => {
          let q = admin
            .from('payments')
            .select('id, amount, payment_method, created_at, invoices(invoice_number, customers(full_name))')
            .order('created_at', { ascending: false })
            .limit(5)
          if (branchId) q = q.eq('branch_id', branchId)
          const { data } = await q
          if (data) {
            for (const p of data) {
              const invArr = p.invoices as unknown as { invoice_number: string; customers: { full_name: string }[] }[] | null
              const invoice = invArr?.[0]
              items.push({
                id: p.id,
                type: 'payment',
                title: `دفعة ${p.amount.toLocaleString('en-GB')} ر.س`,
                description: invoice ? `فاتورة ${invoice.invoice_number} · ${invoice.customers?.[0]?.full_name || ''}` : '',
                timestamp: p.created_at,
                icon: 'money',
              })
            }
          }
        })()
      )
    }

    if (canReferrals) {
      queries.push(
        (async () => {
          let q = admin
            .from('referrals')
            .select('id, customer_name, status, created_at')
            .order('created_at', { ascending: false })
            .limit(5)
          if (branchId) q = q.eq('branch_id', branchId)
          const { data } = await q
          if (data) {
            for (const r of data) {
              items.push({
                id: r.id,
                type: 'referral',
                title: 'إحالة جديدة',
                description: r.customer_name,
                timestamp: r.created_at,
                icon: 'handshake',
              })
            }
          }
        })()
      )
    }

    if (canCustomers) {
      queries.push(
        (async () => {
          let q = admin
            .from('customers')
            .select('id, full_name, created_at')
            .order('created_at', { ascending: false })
            .limit(5)
          if (branchId) q = q.eq('branch_id', branchId)
          const { data } = await q
          if (data) {
            for (const c of data) {
              items.push({
                id: c.id,
                type: 'customer',
                title: 'عميل جديد',
                description: c.full_name,
                timestamp: c.created_at,
                icon: 'user',
              })
            }
          }
        })()
      )
    }

    await Promise.all(queries)

    items.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())

    return { success: true, data: items.slice(0, limit) }
  } catch (e) {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}

// ============================================================
// 8. getBranchInventorySummary
// Per-branch stock health (a super admin sees every branch).
// ============================================================
export interface BranchInventoryRow {
  branchId: string | null
  branchName: string
  tracked: number
  lowStock: number
  outOfStock: number
}

export async function getBranchInventorySummary(): Promise<{
  success: boolean
  data?: BranchInventoryRow[]
  error?: string
}> {
  try {
    const user = await resolveUser()
    if (!hasPerm(user.permissions, 'materials:read')) {
      return { success: false, error: 'غير مصرح' }
    }

    const admin = getSupabaseAdmin()
    const scopedBranch = branchScope(user)

    let branches: Array<{ id: string | null; name: string }> = []
    if (scopedBranch) {
      const { data: branchRow } = await admin
        .from('branches')
        .select('id, name')
        .eq('id', scopedBranch)
        .maybeSingle()
      branches = [{ id: scopedBranch, name: (branchRow as { name?: string } | null)?.name || 'فرعي' }]
    } else {
      const { data: branchRows } = await admin
        .from('branches')
        .select('id, name')
        .eq('is_active', true)
        .order('created_at')
      branches = (branchRows || []).map((b) => ({ id: b.id as string, name: b.name as string }))
    }

    const { data: materials } = await admin
      .from('materials')
      .select('id, name, min_stock')
      .eq('is_active', true)
    const materialRows = (materials || []) as Array<{ id: string; name: string; min_stock: number | null }>
    const branchIds = branches.map((b) => b.id).filter(Boolean) as string[]

    const { data: stocks } = branchIds.length
      ? await admin.from('material_stocks').select('material_id, branch_id, current_stock').in('branch_id', branchIds)
      : { data: [] as Array<{ material_id: string; branch_id: string; current_stock: number }> }

    const balanceKey = (materialId: string, branchId: string | null) => `${materialId}|${branchId}`
    const balances = new Map<string, number>()
    for (const s of (stocks || []) as Array<{ material_id: string; branch_id: string; current_stock: number }>) {
      balances.set(balanceKey(s.material_id, s.branch_id), Number(s.current_stock) || 0)
    }

    const rows: BranchInventoryRow[] = branches.map((branch) => {
      let lowStock = 0
      let outOfStock = 0
      for (const material of materialRows) {
        const stock = balances.get(balanceKey(material.id, branch.id)) ?? 0
        const min = Number(material.min_stock) || 0
        if (stock <= 0) outOfStock++
        else if (min > 0 && stock <= min) lowStock++
      }
      return {
        branchId: branch.id,
        branchName: branch.name,
        tracked: materialRows.length,
        lowStock,
        outOfStock,
      }
    })

    return { success: true, data: rows }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}
// ============================================================
// 7. getDashboardBookings
// Today's work queue + the upcoming days, branch scoped.
// ============================================================
export async function getDashboardBookings(): Promise<{
  success: boolean
  data?: { today: DashboardBookingItem[]; upcoming: DashboardBookingItem[]; late: DashboardBookingItem[] }
  error?: string
}> {
  try {
    const user = await resolveUser()
    if (!hasPerm(user.permissions, 'bookings:read')) {
      return { success: true, data: { today: [], upcoming: [], late: [] } }
    }

    const admin = getSupabaseAdmin()
    const branchId = branchScope(user)
    const todayStr = new Date().toISOString().split('T')[0]
    const fromStr = new Date(Date.now() - 2 * 86400000).toISOString().split('T')[0]

    let q = admin
      .from('bookings')
      .select(`
        id, status, preferred_date, preferred_time, created_at, admin_notes, service_name_snapshot,
        customer:customers(full_name, phone),
        service:services(name),
        vehicle:vehicles(make, model, year)
      `)
      .gte('created_at', fromStr)
      .in('status', ['new', 'contacted', 'in_progress'])
      .order('created_at', { ascending: false })
      .limit(40)
    if (branchId) q = q.eq('branch_id', branchId)

    // Missed appointments: past days **and** today's bookings whose start time
    // passed beyond the grace window without the customer arriving.
    let lateQ = admin
      .from('bookings')
      .select(`
        id, status, preferred_date, preferred_time, created_at, admin_notes, service_name_snapshot,
        customer:customers(full_name, phone),
        service:services(name),
        vehicle:vehicles(make, model, year)
      `)
      .lte('preferred_date', todayStr)
      .in('status', ['new', 'contacted'])
      .order('preferred_date', { ascending: true })
      .limit(12)
    if (branchId) lateQ = lateQ.eq('branch_id', branchId)

    const [{ data, error }, { data: lateData }] = await Promise.all([q, lateQ])

    if (error) {
      return { success: false, error: 'تعذر جلب حجوزات اليوم' }
    }

    const rows = (data || []) as unknown as Array<{
      id: string
      status: string
      preferred_date: string | null
      preferred_time: string | null
      created_at: string
      admin_notes: string | null
      service_name_snapshot: string | null
      customer: { full_name: string; phone: string | null } | { full_name: string; phone: string | null }[] | null
      service: { name: string } | { name: string }[] | null
      vehicle: { make: string; model: string; year: number | null } | { make: string; model: string; year: number | null }[] | null
    }>

    const first = <T,>(value: T | T[] | null): T | null =>
      Array.isArray(value) ? (value[0] ?? null) : (value ?? null)

    const mapped: DashboardBookingItem[] = rows.map((row) => {
      const customer = first(row.customer)
      const service = first(row.service)
      const vehicle = first(row.vehicle)
      return {
        id: row.id,
        status: row.status,
        preferred_date: row.preferred_date,
        preferred_time: row.preferred_time,
        created_at: row.created_at,
        customer_name: customer?.full_name || 'عميل',
        customer_phone: customer?.phone || null,
        service_name: row.service_name_snapshot || service?.name || 'خدمة',
        vehicle_label: vehicle ? `${vehicle.make} ${vehicle.model}${vehicle.year ? ` ${vehicle.year}` : ''}` : null,
      }
    })

    const isCreatedToday = (item: DashboardBookingItem) =>
      String(item.created_at).slice(0, 10) === todayStr

    const today = mapped.filter((item) =>
      item.status === 'in_progress' ||
      item.preferred_date === todayStr ||
      (!item.preferred_date && isCreatedToday(item)),
    )

    const todayIds = new Set(today.map((item) => item.id))
    // Upcoming = appointments already agreed with the customer, i.e. only
    // «تم التواصل» (a contacted booking always has an available time booked).
    const upcoming = mapped
      .filter((item) => !todayIds.has(item.id) && item.status === 'contacted' && item.preferred_date && item.preferred_date > todayStr)
      .sort((a, b) => String(a.preferred_date).localeCompare(String(b.preferred_date)))
      .slice(0, 6)

    const lateMapped = ((lateData || []) as unknown as typeof rows).map((row) => {
      const customer = first(row.customer)
      const service = first(row.service)
      const vehicle = first(row.vehicle)
      return {
        id: row.id,
        status: row.status,
        preferred_date: row.preferred_date,
        preferred_time: row.preferred_time,
        created_at: row.created_at,
        admin_notes: row.admin_notes,
        customer_name: customer?.full_name || 'عميل',
        customer_phone: customer?.phone || null,
        service_name: row.service_name_snapshot || service?.name || 'خدمة',
        vehicle_label: vehicle ? `${vehicle.make} ${vehicle.model}${vehicle.year ? ` ${vehicle.year}` : ''}` : null,
      }
    })

    // A booking is «فائتة الموعد» when its day already passed, **or** when its
    // start time today passed beyond the configured grace window and nobody
    // arrived.
    const nowMs = Date.now()
    const graceMinutes = await getLateGraceMinutes()
    const late = lateMapped
      .filter((item) => {
        if (!item.preferred_date) return false
        if (item.preferred_date < todayStr) return true
        const startStr = `${item.preferred_date}T${(item.preferred_time || '09:00').slice(0, 5)}:00`
        const startMs = new Date(startStr).getTime()
        if (Number.isNaN(startMs)) return false
        return nowMs > startMs + graceMinutes * 60000
      })
      .slice(0, 6)

    return {
      success: true,
      data: {
        today: today.slice(0, 8),
        upcoming,
        late,
      },
    }
  } catch {
    return { success: false, error: 'حدث خطأ غير متوقع' }
  }
}
