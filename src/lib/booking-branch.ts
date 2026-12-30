import type { SupabaseClient } from '@supabase/supabase-js'

type Row = Record<string, unknown>

/**
 * Keeps a booking's customer inside the booking's own branch.
 *
 * Branch RLS on `customers` hides rows that belong to another branch, so a
 * booking whose customer sits elsewhere loses its name/phone in the list.
 * Data stays per-branch: when the customer is only used by this booking it is
 * moved; when other branches already use it, a branch-local copy is created
 * and this booking is repointed to it (phones are unique per branch, not
 * globally).
 */
export async function ensureBookingCustomerBranch(
  admin: SupabaseClient,
  bookingId: string,
  branchId: string | null | undefined,
): Promise<void> {
  if (!bookingId || !branchId) return

  try {
    const { data: booking } = await admin
      .from('bookings')
      .select('customer_id')
      .eq('id', bookingId)
      .maybeSingle()
    const customerId = booking?.customer_id as string | null | undefined
    if (!customerId) return

    const { data: customer } = await admin
      .from('customers')
      .select('id, full_name, phone, email, source, notes, is_active, referred_by_dealer_id, branch_id')
      .eq('id', customerId)
      .maybeSingle()
    if (!customer || customer.branch_id === branchId) return

    // Other bookings of this customer that live outside the target branch.
    const { data: siblings } = await admin
      .from('bookings')
      .select('id, branch_id')
      .eq('customer_id', customerId)
    const usedElsewhere = (siblings || []).some(
      (b: Row) => b.id !== bookingId && b.branch_id !== branchId,
    )

    if (!usedElsewhere) {
      await admin.from('customers').update({ branch_id: branchId }).eq('id', customerId)
      return
    }

    // Shared customer: reuse an existing row of this branch, else clone one.
    const { data: sameBranch } = await admin
      .from('customers')
      .select('id')
      .eq('branch_id', branchId)
      .eq('phone', customer.phone)
      .maybeSingle()

    if (sameBranch) {
      await admin.from('bookings').update({ customer_id: sameBranch.id }).eq('id', bookingId)
      return
    }

    const { data: clone } = await admin
      .from('customers')
      .insert({
        full_name: customer.full_name,
        phone: customer.phone,
        email: customer.email,
        source: customer.source,
        notes: customer.notes,
        is_active: customer.is_active,
        referred_by_dealer_id: customer.referred_by_dealer_id,
        branch_id: branchId,
      })
      .select('id')
      .maybeSingle()

    if (clone?.id) {
      await admin.from('bookings').update({ customer_id: clone.id }).eq('id', bookingId)
    }
  } catch (err) {
    // Display-only concern: never break the booking flow because of it.
    console.error('ensureBookingCustomerBranch error:', err)
  }
}
