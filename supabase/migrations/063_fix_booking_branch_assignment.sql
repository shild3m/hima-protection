-- ============================================================
-- 063: Fix booking branch assignment
--   1) Correct bookings whose notes name a different branch than branch_id
--   2) Stop the insert trigger from forcing the logged-in staff user's branch
--      on public-form bookings (the branch selected in the form wins)
-- ============================================================

-- 1) Repair existing misassigned bookings using the "الفرع: <name>" note.
UPDATE public.bookings b
SET branch_id = br.id
FROM public.branches br
WHERE br.is_active = true
  AND b.customer_notes LIKE 'الفرع: ' || br.name || '%'
  AND b.branch_id IS DISTINCT FROM br.id;

-- 2) Replace the trigger: only fill branch_id when it was not provided.
--    Staff-created admin bookings set branch_id explicitly in the server action;
--    public bookings set the selected branch after the RPC, so the trigger only
--    needs a safe default (first active branch).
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

  SELECT id INTO v_branch FROM public.branches WHERE is_active = true ORDER BY created_at LIMIT 1;
  NEW.branch_id := v_branch;
  RETURN NEW;
END;
$$;
