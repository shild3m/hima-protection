-- 075: Accounting foundation.
-- Creates branch-aware accounting periods, immutable financial snapshots and
-- their detail lines. Purchases and suppliers are intentionally out of scope.

BEGIN;

-- 1) Accounting periods: branch-specific or consolidated.
CREATE TABLE IF NOT EXISTS public.accounting_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type text NOT NULL CHECK (scope_type IN ('branch', 'consolidated')),
  branch_id uuid REFERENCES public.branches(id) ON DELETE RESTRICT,
  period_type text NOT NULL CHECK (period_type IN ('month', 'quarter', 'year')),
  period_key text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'review', 'soft_closed', 'closed', 'reopened')),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  soft_closed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  soft_closed_at timestamptz,
  closed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  closed_at timestamptz,
  reopened_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reopened_at timestamptz,
  reopening_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (scope_type = 'branch' AND branch_id IS NOT NULL)
    OR (scope_type = 'consolidated' AND branch_id IS NULL)
  ),
  CHECK (start_date <= end_date)
);

CREATE UNIQUE INDEX IF NOT EXISTS accounting_periods_unique_key_idx
  ON public.accounting_periods (
    scope_type,
    COALESCE(branch_id, '00000000-0000-0000-0000-000000000000'::uuid),
    period_type,
    period_key
  );

CREATE INDEX IF NOT EXISTS accounting_periods_branch_status_idx
  ON public.accounting_periods (branch_id, status, start_date DESC);

CREATE INDEX IF NOT EXISTS accounting_periods_type_key_idx
  ON public.accounting_periods (period_type, period_key);

-- 2) Frozen totals for review, soft close and final close.
CREATE TABLE IF NOT EXISTS public.accounting_period_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_id uuid NOT NULL REFERENCES public.accounting_periods(id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  snapshot_type text NOT NULL CHECK (snapshot_type IN ('preview', 'soft_close', 'final_close', 'reopen')),
  cutoff_date date NOT NULL,
  currency text NOT NULL DEFAULT 'SAR',
  policy_version text NOT NULL DEFAULT 'v1',
  gross_sales numeric(14,2) NOT NULL DEFAULT 0,
  discount_total numeric(14,2) NOT NULL DEFAULT 0,
  net_sales_before_refunds numeric(14,2) NOT NULL DEFAULT 0,
  refund_total numeric(14,2) NOT NULL DEFAULT 0,
  refund_net_sales numeric(14,2) NOT NULL DEFAULT 0,
  refund_tax_total numeric(14,2) NOT NULL DEFAULT 0,
  tax_total numeric(14,2) NOT NULL DEFAULT 0,
  net_sales numeric(14,2) NOT NULL DEFAULT 0,
  collected_total numeric(14,2) NOT NULL DEFAULT 0,
  refund_payable_total numeric(14,2) NOT NULL DEFAULT 0,
  outstanding_total numeric(14,2) NOT NULL DEFAULT 0,
  expense_gross_total numeric(14,2) NOT NULL DEFAULT 0,
  inventory_cost_reversal_total numeric(14,2) NOT NULL DEFAULT 0,
  expense_net_total numeric(14,2) NOT NULL DEFAULT 0,
  commission_approved_total numeric(14,2) NOT NULL DEFAULT 0,
  commission_paid_total numeric(14,2) NOT NULL DEFAULT 0,
  net_profit numeric(14,2) NOT NULL DEFAULT 0,
  net_cash_flow numeric(14,2) NOT NULL DEFAULT 0,
  margin_percent numeric(9,4) NOT NULL DEFAULT 0,
  invoice_count integer NOT NULL DEFAULT 0 CHECK (invoice_count >= 0),
  payment_count integer NOT NULL DEFAULT 0 CHECK (payment_count >= 0),
  expense_count integer NOT NULL DEFAULT 0 CHECK (expense_count >= 0),
  commission_count integer NOT NULL DEFAULT 0 CHECK (commission_count >= 0),
  warnings jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  closing_notes text,
  content_hash text,
  report_number text,
  is_current boolean NOT NULL DEFAULT true,
  superseded_at timestamptz,
  generated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (period_id, version)
);

CREATE UNIQUE INDEX IF NOT EXISTS accounting_snapshots_current_period_idx
  ON public.accounting_period_snapshots (period_id)
  WHERE is_current = true;

CREATE UNIQUE INDEX IF NOT EXISTS accounting_snapshots_report_number_idx
  ON public.accounting_period_snapshots (report_number)
  WHERE report_number IS NOT NULL;

CREATE INDEX IF NOT EXISTS accounting_snapshots_period_generated_idx
  ON public.accounting_period_snapshots (period_id, generated_at DESC);

-- Optional pointer to the current frozen version.
ALTER TABLE public.accounting_periods
  ADD COLUMN IF NOT EXISTS current_snapshot_id uuid REFERENCES public.accounting_period_snapshots(id) ON DELETE SET NULL;

-- 3) Detailed lines belonging to a frozen snapshot.
CREATE TABLE IF NOT EXISTS public.accounting_snapshot_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  snapshot_id uuid NOT NULL REFERENCES public.accounting_period_snapshots(id) ON DELETE CASCADE,
  line_type text NOT NULL CHECK (
    line_type IN ('invoice', 'payment', 'expense', 'commission', 'receivable', 'refund', 'inventory_cost_reversal')
  ),
  source_id uuid,
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  document_number text,
  transaction_date date,
  party_name text,
  category text,
  description text,
  direction text NOT NULL DEFAULT 'neutral' CHECK (direction IN ('in', 'out', 'neutral')),
  amount numeric(14,2) NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS accounting_snapshot_lines_snapshot_idx
  ON public.accounting_snapshot_lines (snapshot_id, transaction_date);

CREATE INDEX IF NOT EXISTS accounting_snapshot_lines_source_idx
  ON public.accounting_snapshot_lines (source_id);

-- 4) Timestamp and immutability guards.
CREATE OR REPLACE FUNCTION public.set_accounting_period_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS accounting_periods_set_updated_at ON public.accounting_periods;
CREATE TRIGGER accounting_periods_set_updated_at
BEFORE UPDATE ON public.accounting_periods
FOR EACH ROW
EXECUTE FUNCTION public.set_accounting_period_updated_at();

CREATE OR REPLACE FUNCTION public.protect_accounting_snapshot_values()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Accounting snapshots cannot be deleted';
  END IF;

  IF OLD.period_id IS DISTINCT FROM NEW.period_id
    OR OLD.version IS DISTINCT FROM NEW.version
    OR OLD.snapshot_type IS DISTINCT FROM NEW.snapshot_type
    OR OLD.cutoff_date IS DISTINCT FROM NEW.cutoff_date
    OR OLD.currency IS DISTINCT FROM NEW.currency
    OR OLD.policy_version IS DISTINCT FROM NEW.policy_version
    OR OLD.gross_sales IS DISTINCT FROM NEW.gross_sales
    OR OLD.discount_total IS DISTINCT FROM NEW.discount_total
    OR OLD.net_sales_before_refunds IS DISTINCT FROM NEW.net_sales_before_refunds
    OR OLD.refund_total IS DISTINCT FROM NEW.refund_total
    OR OLD.refund_net_sales IS DISTINCT FROM NEW.refund_net_sales
    OR OLD.refund_tax_total IS DISTINCT FROM NEW.refund_tax_total
    OR OLD.tax_total IS DISTINCT FROM NEW.tax_total
    OR OLD.net_sales IS DISTINCT FROM NEW.net_sales
    OR OLD.collected_total IS DISTINCT FROM NEW.collected_total
    OR OLD.refund_payable_total IS DISTINCT FROM NEW.refund_payable_total
    OR OLD.outstanding_total IS DISTINCT FROM NEW.outstanding_total
    OR OLD.expense_gross_total IS DISTINCT FROM NEW.expense_gross_total
    OR OLD.inventory_cost_reversal_total IS DISTINCT FROM NEW.inventory_cost_reversal_total
    OR OLD.expense_net_total IS DISTINCT FROM NEW.expense_net_total
    OR OLD.commission_approved_total IS DISTINCT FROM NEW.commission_approved_total
    OR OLD.commission_paid_total IS DISTINCT FROM NEW.commission_paid_total
    OR OLD.net_profit IS DISTINCT FROM NEW.net_profit
    OR OLD.net_cash_flow IS DISTINCT FROM NEW.net_cash_flow
    OR OLD.margin_percent IS DISTINCT FROM NEW.margin_percent
    OR OLD.warnings IS DISTINCT FROM NEW.warnings
    OR OLD.source_counts IS DISTINCT FROM NEW.source_counts
  THEN
    RAISE EXCEPTION 'Accounting snapshot values are immutable';
  END IF;

  IF OLD.report_number IS NOT NULL AND OLD.report_number IS DISTINCT FROM NEW.report_number THEN
    RAISE EXCEPTION 'Accounting report number is immutable';
  END IF;

  IF OLD.content_hash IS NOT NULL AND OLD.content_hash IS DISTINCT FROM NEW.content_hash THEN
    RAISE EXCEPTION 'Accounting snapshot hash is immutable';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_accounting_snapshot_values_trigger ON public.accounting_period_snapshots;
CREATE TRIGGER protect_accounting_snapshot_values_trigger
BEFORE UPDATE OR DELETE ON public.accounting_period_snapshots
FOR EACH ROW
EXECUTE FUNCTION public.protect_accounting_snapshot_values();

-- 5) Secure read helpers used by snapshot policies.
CREATE OR REPLACE FUNCTION public.can_read_accounting_period(p_period_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_permission(auth.uid(), 'accounting', 'read')
    AND EXISTS (
      SELECT 1
      FROM public.accounting_periods p
      WHERE p.id = p_period_id
        AND (
          public.is_super_admin(auth.uid())
          OR (p.scope_type = 'branch' AND p.branch_id = public.get_user_branch_id(auth.uid()))
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.can_read_accounting_snapshot(p_snapshot_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_permission(auth.uid(), 'accounting', 'read')
    AND EXISTS (
      SELECT 1
      FROM public.accounting_period_snapshots s
      JOIN public.accounting_periods p ON p.id = s.period_id
      WHERE s.id = p_snapshot_id
        AND (
          public.is_super_admin(auth.uid())
          OR (p.scope_type = 'branch' AND p.branch_id = public.get_user_branch_id(auth.uid()))
        )
    );
$$;

REVOKE ALL ON FUNCTION public.can_read_accounting_period(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_read_accounting_snapshot(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_accounting_period(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_read_accounting_snapshot(uuid) TO authenticated, service_role;

-- 6) RLS: reads are branch-aware, writes go through authorized server actions.
ALTER TABLE public.accounting_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_period_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_snapshot_lines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS accounting_periods_select ON public.accounting_periods;
CREATE POLICY accounting_periods_select
ON public.accounting_periods
FOR SELECT
TO authenticated
USING (
  public.has_permission(auth.uid(), 'accounting', 'read')
  AND (
    public.is_super_admin(auth.uid())
    OR (scope_type = 'branch' AND branch_id = public.get_user_branch_id(auth.uid()))
  )
);

DROP POLICY IF EXISTS accounting_snapshots_select ON public.accounting_period_snapshots;
CREATE POLICY accounting_snapshots_select
ON public.accounting_period_snapshots
FOR SELECT
TO authenticated
USING (public.can_read_accounting_period(period_id));

DROP POLICY IF EXISTS accounting_snapshot_lines_select ON public.accounting_snapshot_lines;
CREATE POLICY accounting_snapshot_lines_select
ON public.accounting_snapshot_lines
FOR SELECT
TO authenticated
USING (public.can_read_accounting_snapshot(snapshot_id));

REVOKE ALL ON public.accounting_periods, public.accounting_period_snapshots, public.accounting_snapshot_lines FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.accounting_periods, public.accounting_period_snapshots, public.accounting_snapshot_lines FROM authenticated;
GRANT SELECT ON public.accounting_periods, public.accounting_period_snapshots, public.accounting_snapshot_lines TO authenticated;
GRANT ALL ON public.accounting_periods, public.accounting_period_snapshots, public.accounting_snapshot_lines TO service_role;

-- 7) Permissions. No role receives access without an explicit grant below.
INSERT INTO public.permissions (resource, action) VALUES
  ('accounting', 'read'),
  ('accounting', 'close'),
  ('accounting', 'reopen'),
  ('accounting', 'reports'),
  ('accounting', 'settings')
ON CONFLICT (resource, action) DO NOTHING;

-- Super admin must receive every new permission explicitly.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.resource = 'accounting'
WHERE r.name = 'super_admin'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Accountant can review, close and issue reports. Reopening remains restricted.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p
  ON p.resource = 'accounting' AND p.action IN ('read', 'close', 'reports')
WHERE r.name = 'accountant'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Branch admin can view accounting for their own branch only.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p
  ON p.resource = 'accounting' AND p.action = 'read'
WHERE r.name = 'branch_admin'
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
