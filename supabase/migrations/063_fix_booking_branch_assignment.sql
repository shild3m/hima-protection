UPDATE public.bookings b
SET branch_id = br.id
FROM public.branches br
WHERE br.is_active = true
  AND b.customer_notes LIKE 'الفرع: ' || br.name || '%'
  AND b.branch_id IS DISTINCT FROM br.id;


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
