-- ============================================================
-- 056 — Branch isolation foundation
--   branches table, branch_id on staff + business tables,
--   branch helper functions, backfill from existing site_info.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  code text NOT NULL UNIQUE,
  maps_url text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Seed branches from the existing public site_info JSON.
WITH src AS (
  SELECT value::jsonb AS v
  FROM public.system_settings
  WHERE key = 'site_info'
)
INSERT INTO public.branches (name, code, maps_url)
SELECT
  COALESCE(NULLIF(b.j ->> 'name', ''), 'فرع'),
  'branch_' || b.ord::text,
  NULLIF(b.j ->> 'mapsUrl', '')
FROM src, jsonb_array_elements(src.v -> 'branches') WITH ORDINALITY AS b(j, ord)
ON CONFLICT (code) DO NOTHING;

-- Fallback when site_info has no branches yet.
INSERT INTO public.branches (name, code)
SELECT 'الرياض', 'branch_default'
WHERE NOT EXISTS (SELECT 1 FROM public.branches);

-- Add branch_id to every business table that exists.
DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'staff',
    'services',
    'service_images',
    'service_materials',
    'customers',
    'customer_notes',
    'vehicles',
    'bookings',
    'booking_items',
    'booking_status_history',
    'invoices',
    'invoice_items',
    'payments',
    'materials',
    'inventory_transactions',
    'inventory_reservations',
    'expenses',
    'offers',
    'referrals',
    'referral_services',
    'commissions',
    'commission_rules',
    'notifications',
    'audit_logs'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id)',
        t
      );
      EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (branch_id)', 'idx_' || t || '_branch_id', t);
    END IF;
  END LOOP;
END $$;

-- Helper: is this user the one global super_admin?
CREATE OR REPLACE FUNCTION public.is_super_admin(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.staff
    WHERE user_id = p_user_id
      AND role = 'super_admin'
      AND is_active = true
  );
$$;

-- Helper: the caller's assigned branch.
CREATE OR REPLACE FUNCTION public.get_user_branch_id(p_user_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.branch_id
  FROM public.staff s
  WHERE s.user_id = p_user_id
    AND s.is_active = true
  LIMIT 1;
$$;

-- Helper: full access roles (super_admin + branch_admin).
CREATE OR REPLACE FUNCTION public.has_full_access(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.get_user_role(p_user_id) IN ('super_admin', 'branch_admin');
$$;

-- Backfill existing rows to the first branch; super_admin stays global.
DO $$
DECLARE
  v_first uuid;
  t text;
  tables text[] := ARRAY[
    'services', 'service_images', 'service_materials', 'customers', 'customer_notes',
    'vehicles', 'bookings', 'booking_items', 'booking_status_history', 'invoices',
    'invoice_items', 'payments', 'materials', 'inventory_transactions',
    'inventory_reservations', 'expenses', 'offers', 'referrals', 'referral_services',
    'commissions', 'commission_rules', 'notifications', 'audit_logs'
  ];
BEGIN
  SELECT id INTO v_first FROM public.branches ORDER BY created_at LIMIT 1;

  FOREACH t IN ARRAY tables LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('UPDATE public.%I SET branch_id = $1 WHERE branch_id IS NULL', t) USING v_first;
    END IF;
  END LOOP;

  UPDATE public.staff
  SET branch_id = v_first
  WHERE branch_id IS NULL AND role <> 'super_admin';
END $$;
