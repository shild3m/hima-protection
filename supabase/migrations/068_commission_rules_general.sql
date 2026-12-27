-- ============================================================
-- 068 - Commission rules are company policy
--
-- The owner decided every commission rule is GENERAL: both branches
-- read and apply the same rate. Existing rules that were backfilled to
-- a branch (migration 056/064) become general again.
-- ============================================================

UPDATE public.commission_rules
SET branch_id = NULL, updated_at = now()
WHERE branch_id IS NOT NULL;
