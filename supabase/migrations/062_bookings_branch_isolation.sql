-- ============================================================
-- 062: Bookings branch isolation
--   * Backfill existing bookings.branch_id (from notes + default branch)
--   * Auto-assign branch_id on every new booking
--   * Restrict bookings RLS policies to the caller's branch
--     (public.is_super_admin / public.has_full_access bypass)
-- ============================================================

-- 1) Backfill bookings created via the public form where the chosen branch
--    was stored in customer_notes as "الفرع: <branch name>".
UPDATE public.bookings b
SET branch_id = br.id
FROM public.branches br
WHERE b.branch_id IS NULL
  AND br.is_active = true
  AND b.customer_notes LIKE 'الفرع: ' || br.name || '%';

-- 2) Any remaining NULL bookings go to the first active branch.
DO $$
DECLARE
  v_default uuid;
BEGIN
  SELECT id INTO v_default FROM public.branches WHERE is_active = true ORDER BY created_at LIMIT 1;
  IF v_default IS NOT NULL THEN
    UPDATE public.bookings SET branch_id = v_default WHERE branch_id IS NULL;
  END IF;
END $$;

-- 3) Auto-assign branch_id on insert when not explicitly provided.
CREATE OR REPLACE FUNCTION public.set_booking_branch_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_branch uuid;
BEGIN
  IF NEW.branch_id IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL THEN
    v_branch := public.get_user_branch_id(auth.uid());
  END IF;

  IF v_branch IS NULL THEN
    SELECT id INTO v_branch FROM public.branches WHERE is_active = true ORDER BY created_at LIMIT 1;
  END IF;

  NEW.branch_id := v_branch;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_booking_branch_id ON public.bookings;
CREATE TRIGGER set_booking_branch_id
  BEFORE INSERT ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_booking_branch_id();

-- 4) Branch-scoped RLS policies for bookings.
DROP POLICY IF EXISTS "staff_select_bookings" ON public.bookings;
CREATE POLICY "staff_select_bookings"
  ON public.bookings FOR SELECT
  USING (
    public.has_permission(auth.uid(), 'bookings', 'read')
    AND (
      public.is_super_admin(auth.uid())
      OR branch_id = public.get_user_branch_id(auth.uid())
    )
  );

DROP POLICY IF EXISTS "staff_insert_bookings" ON public.bookings;
CREATE POLICY "staff_insert_bookings"
  ON public.bookings FOR INSERT
  WITH CHECK (
    public.has_permission(auth.uid(), 'bookings', 'create')
    AND (
      public.is_super_admin(auth.uid())
      OR branch_id = public.get_user_branch_id(auth.uid())
    )
  );

DROP POLICY IF EXISTS "staff_update_bookings" ON public.bookings;
CREATE POLICY "staff_update_bookings"
  ON public.bookings FOR UPDATE
  USING (
    public.has_permission(auth.uid(), 'bookings', 'update')
    AND (
      public.is_super_admin(auth.uid())
      OR branch_id = public.get_user_branch_id(auth.uid())
    )
  )
  WITH CHECK (
    public.has_permission(auth.uid(), 'bookings', 'update')
    AND (
      public.is_super_admin(auth.uid())
      OR branch_id = public.get_user_branch_id(auth.uid())
    )
  );
