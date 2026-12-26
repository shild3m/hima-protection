-- Dealers belong to a branch.
--
-- Rule:
--   * dealer created by a branch manager  -> branch = the manager's branch (automatic)
--   * dealer created by super_admin       -> branch must be chosen explicitly
--
-- Adds the missing branch_id column on dealers (056 did not include it),
-- indexes it, and backfills existing dealers to the first branch so no row
-- stays NULL.
--
-- Run this in the Supabase SQL editor.

ALTER TABLE public.dealers
  ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id);

CREATE INDEX IF NOT EXISTS idx_dealers_branch_id ON public.dealers(branch_id);

DO $$
DECLARE
  v_first uuid;
BEGIN
  SELECT id INTO v_first FROM public.branches ORDER BY created_at LIMIT 1;
  IF v_first IS NOT NULL THEN
    UPDATE public.dealers SET branch_id = v_first WHERE branch_id IS NULL;
  END IF;
END $$;
