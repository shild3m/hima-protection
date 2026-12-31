-- ============================================================
-- 071: Drop the old "same service, same slot" unique constraint
--
-- `uniq_booking_active_slot` was created for the original booking model, where
-- one appointment meant exactly one car, so the same service could never be
-- booked twice at the same branch + date + time.
--
-- The workshop now runs on the operational capacity model instead: the center
-- can serve N cars at the same time (configurable from الإعدادات → إعدادات
-- المركز), and a manager may deliberately override a busy slot. So as long as
-- the center has room, the same service may be booked at the same time.
--
-- Availability is enforced by the app (peak concurrent cars <= capacity) and
-- every override is recorded in the audit log.
-- ============================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'uniq_booking_active_slot'
      AND conrelid = 'public.bookings'::regclass
  ) THEN
    ALTER TABLE public.bookings DROP CONSTRAINT uniq_booking_active_slot;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_class
    WHERE relname = 'uniq_booking_active_slot'
      AND relkind = 'i'
  ) THEN
    DROP INDEX IF EXISTS public.uniq_booking_active_slot;
  END IF;
END $$;
