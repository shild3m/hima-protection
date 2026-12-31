-- ============================================================
-- 070: Allow any booking status to change to any other valid status
--
-- The admin UI and the server action already allow every status to move to
-- every other status (the manager must be able to revert «تم التواصل» back to
-- «جديد», cancel a car in service, or reopen a completed booking).
--
-- The old trigger still enforced a forward-only path and only super_admin
-- could bypass it, so branch managers got:
--   "Booking status transition from contacted to new is not allowed"
--
-- Permissions (bookings:update) and branch scope are enforced by the app and
-- by the bookings RLS policies, so the trigger only keeps the status value valid.
-- ============================================================

CREATE OR REPLACE FUNCTION public.enforce_booking_status_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_valid_statuses text[] := ARRAY['new','contacted','in_progress','completed','cancelled'];
  v_new_status text := NEW.status;
  v_old_status text := OLD.status;
BEGIN
  IF v_new_status = v_old_status THEN
    RETURN NEW;
  END IF;

  IF NOT (v_new_status = ANY(v_valid_statuses)) THEN
    RAISE EXCEPTION 'Invalid booking status: %', v_new_status;
  END IF;

  -- Any valid status may change to any other valid status (forward, revert,
  -- cancel, reopen). Who may do it, and to which branch's bookings, is decided
  -- by the app permissions and the RLS policies on public.bookings.
  RETURN NEW;
END;
$$;
