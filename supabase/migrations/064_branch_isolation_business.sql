
DO $$
DECLARE
  v_default uuid;
BEGIN
  SELECT id INTO v_default FROM public.branches WHERE is_active = true ORDER BY created_at LIMIT 1;
  IF v_default IS NULL THEN RETURN; END IF;

  -- Child tables: inherit the parent's branch first.
  UPDATE public.invoice_items x SET branch_id = p.branch_id
    FROM public.invoices p WHERE x.invoice_id = p.id AND x.branch_id IS NULL AND p.branch_id IS NOT NULL;

  UPDATE public.booking_items x SET branch_id = p.branch_id
    FROM public.bookings p WHERE x.booking_id = p.id AND x.branch_id IS NULL AND p.branch_id IS NOT NULL;

  UPDATE public.booking_status_history x SET branch_id = p.branch_id
    FROM public.bookings p WHERE x.booking_id = p.id AND x.branch_id IS NULL AND p.branch_id IS NOT NULL;

  UPDATE public.customer_notes x SET branch_id = p.branch_id
    FROM public.customers p WHERE x.customer_id = p.id AND x.branch_id IS NULL AND p.branch_id IS NOT NULL;

  UPDATE public.payments x SET branch_id = p.branch_id
    FROM public.invoices p WHERE x.invoice_id = p.id AND x.branch_id IS NULL AND p.branch_id IS NOT NULL;

  UPDATE public.inventory_reservations x SET branch_id = p.branch_id
    FROM public.bookings p WHERE x.booking_id = p.id AND x.branch_id IS NULL AND p.branch_id IS NOT NULL;

  UPDATE public.referrals x SET branch_id = d.branch_id
    FROM public.dealers d WHERE x.dealer_id = d.id AND x.branch_id IS NULL AND d.branch_id IS NOT NULL;

  UPDATE public.commissions x SET branch_id = r.branch_id
    FROM public.referrals r WHERE x.referral_id = r.id AND x.branch_id IS NULL AND r.branch_id IS NOT NULL;

  -- Actor-based tables.
  UPDATE public.audit_logs a SET branch_id = s.branch_id
    FROM public.staff s WHERE a.user_id = s.user_id AND a.branch_id IS NULL AND s.branch_id IS NOT NULL;

  UPDATE public.notifications n SET branch_id = s.branch_id
    FROM public.staff s WHERE n.user_id = s.user_id AND n.branch_id IS NULL AND s.branch_id IS NOT NULL;

  -- Remaining rows on business tables go to the default branch.
  UPDATE public.staff SET branch_id = v_default WHERE branch_id IS NULL AND role <> 'super_admin';
  UPDATE public.dealers SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.customers SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.vehicles SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.expenses SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.inventory_transactions SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.inventory_reservations SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.invoice_items SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.booking_items SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.booking_status_history SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.customer_notes SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.payments SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.referrals SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.commissions SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.audit_logs SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.notifications SET branch_id = v_default WHERE branch_id IS NULL;
  UPDATE public.invoices SET branch_id = v_default WHERE branch_id IS NULL;
END $$;

-- ------------------------------------------------------------
-- 2) Generic trigger: stamp branch_id when missing on INSERT
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_business_branch_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  j jsonb := to_jsonb(NEW);
  v_branch uuid;
BEGIN
  IF NEW.branch_id IS NOT NULL THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME = 'staff' AND j->>'role' = 'super_admin' THEN RETURN NEW; END IF;

  -- Prefer the parent row's branch when a parent id exists.
  IF j ? 'invoice_id' AND j->>'invoice_id' IS NOT NULL THEN
    SELECT branch_id INTO v_branch FROM public.invoices WHERE id = (j->>'invoice_id')::uuid;
  ELSIF j ? 'purchase_id' AND j->>'purchase_id' IS NOT NULL THEN
    SELECT branch_id INTO v_branch FROM public.purchases WHERE id = (j->>'purchase_id')::uuid;
  ELSIF j ? 'booking_id' AND j->>'booking_id' IS NOT NULL THEN
    SELECT branch_id INTO v_branch FROM public.bookings WHERE id = (j->>'booking_id')::uuid;
  ELSIF j ? 'referral_id' AND j->>'referral_id' IS NOT NULL THEN
    SELECT branch_id INTO v_branch FROM public.referrals WHERE id = (j->>'referral_id')::uuid;
  ELSIF j ? 'customer_id' AND j->>'customer_id' IS NOT NULL THEN
    SELECT branch_id INTO v_branch FROM public.customers WHERE id = (j->>'customer_id')::uuid;
  ELSIF j ? 'dealer_id' AND j->>'dealer_id' IS NOT NULL THEN
    SELECT branch_id INTO v_branch FROM public.dealers WHERE id = (j->>'dealer_id')::uuid;
  END IF;

  IF v_branch IS NULL AND auth.uid() IS NOT NULL THEN
    v_branch := public.get_user_branch_id(auth.uid());
  END IF;

  IF v_branch IS NULL AND j ? 'user_id' AND j->>'user_id' IS NOT NULL THEN
    SELECT branch_id INTO v_branch FROM public.staff WHERE user_id = (j->>'user_id')::uuid;
  END IF;

  IF v_branch IS NULL THEN
    SELECT id INTO v_branch FROM public.branches WHERE is_active = true ORDER BY created_at LIMIT 1;
  END IF;

  NEW.branch_id := v_branch;
  RETURN NEW;
END $$;

DO $$
DECLARE t text;
  tables text[] := ARRAY[
    'staff', 'dealers', 'customers', 'customer_notes', 'vehicles',
    'materials', 'purchases', 'purchase_items',
    'booking_items', 'booking_status_history', 'invoices', 'invoice_items',
    'payments', 'expenses', 'inventory_transactions', 'inventory_reservations',
    'referrals', 'commissions', 'audit_logs', 'notifications'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_set_business_branch_id ON public.%I', t);
      EXECUTE format(
        'CREATE TRIGGER trg_set_business_branch_id BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_business_branch_id()',
        t
      );
    END IF;
  END LOOP;
END $$;

-- ------------------------------------------------------------
-- 3) Branch-scoped RLS policies for all business tables
-- ------------------------------------------------------------
DO $$
DECLARE
  rec record;
  pred text := '(public.is_super_admin(auth.uid()) OR branch_id = public.get_user_branch_id(auth.uid()))';
BEGIN
  FOR rec IN
    SELECT * FROM (VALUES
      -- table, policy name, command, permission resource, permission action
      ('staff', 'staff_select_staff', 'SELECT', 'staff', 'read'),
      ('staff', 'admin_insert_staff', 'INSERT', 'staff', 'create'),
      ('staff', 'admin_update_staff', 'UPDATE', 'staff', 'update'),

      ('dealers', 'staff_select_all_dealers', 'SELECT', 'dealers', 'read'),
      ('dealers', 'staff_insert_dealers', 'INSERT', 'dealers', 'create'),
      ('dealers', 'staff_update_dealers', 'UPDATE', 'dealers', 'update'),
      ('dealers', 'staff_delete_dealers', 'DELETE', 'dealers', 'delete'),

      ('customers', 'staff_select_customers', 'SELECT', 'customers', 'read'),
      ('customers', 'staff_insert_customers', 'INSERT', 'customers', 'create'),
      ('customers', 'staff_update_customers', 'UPDATE', 'customers', 'update'),

      ('customer_notes', 'staff_select_customer_notes', 'SELECT', 'customers', 'read'),
      ('customer_notes', 'staff_insert_customer_notes', 'INSERT', 'customers', 'create'),
      ('customer_notes', 'staff_update_customer_notes', 'UPDATE', 'customers', 'update'),
      ('customer_notes', 'staff_delete_customer_notes', 'DELETE', 'customers', 'delete'),

      ('vehicles', 'staff_select_vehicles', 'SELECT', 'vehicles', 'read'),
      ('vehicles', 'staff_insert_vehicles', 'INSERT', 'vehicles', 'create'),
      ('vehicles', 'staff_update_vehicles', 'UPDATE', 'vehicles', 'update'),

      ('booking_items', 'staff_select_booking_items', 'SELECT', 'bookings', 'read'),
      ('booking_items', 'staff_insert_booking_items', 'INSERT', 'bookings', 'create'),
      ('booking_items', 'staff_update_booking_items', 'UPDATE', 'bookings', 'update'),
      ('booking_items', 'staff_delete_booking_items', 'DELETE', 'bookings', 'delete'),

      ('booking_status_history', 'staff_select_booking_status_history', 'SELECT', 'bookings', 'read'),
      ('booking_status_history', 'staff_insert_booking_status_history', 'INSERT', 'bookings', 'create'),

      ('invoices', 'staff_select_invoices', 'SELECT', 'invoices', 'read'),
      ('invoices', 'staff_insert_invoices', 'INSERT', 'invoices', 'create'),
      ('invoices', 'staff_update_invoices', 'UPDATE', 'invoices', 'update'),

      ('invoice_items', 'staff_select_invoice_items', 'SELECT', 'invoices', 'read'),
      ('invoice_items', 'staff_insert_invoice_items', 'INSERT', 'invoices', 'create'),
      ('invoice_items', 'staff_update_invoice_items', 'UPDATE', 'invoices', 'update'),
      ('invoice_items', 'staff_delete_invoice_items', 'DELETE', 'invoices', 'delete'),

      ('payments', 'staff_select_payments', 'SELECT', 'payments', 'read'),
      ('payments', 'staff_insert_payments', 'INSERT', 'payments', 'create'),

      ('expenses', 'staff_select_expenses', 'SELECT', 'expenses', 'read'),
      ('expenses', 'staff_insert_expenses', 'INSERT', 'expenses', 'create'),
      ('expenses', 'staff_update_expenses', 'UPDATE', 'expenses', 'update'),
      ('expenses', 'staff_delete_expenses', 'DELETE', 'expenses', 'delete'),

      ('inventory_transactions', 'staff_select_inventory', 'SELECT', 'inventory', 'read'),
      ('inventory_reservations', 'staff_select_inventory_reservations', 'SELECT', 'inventory', 'read'),

      ('referrals', 'staff_select_all_referrals', 'SELECT', 'referrals', 'read'),
      ('referrals', 'staff_update_referrals', 'UPDATE', 'referrals', 'update'),

      ('commissions', 'staff_select_all_commissions', 'SELECT', 'commissions', 'read'),
      ('commissions', 'staff_update_commissions', 'UPDATE', 'commissions', 'update'),

      ('audit_logs', 'admin_select_audit_logs', 'SELECT', 'audit_logs', 'read')
    ) AS v(tbl, pol, cmd, res, act)
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', rec.pol, rec.tbl);
    IF rec.cmd = 'SELECT' THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT USING (public.has_permission(auth.uid(), %L, %L) AND %s)',
        rec.pol, rec.tbl, rec.res, rec.act, pred
      );
    ELSIF rec.cmd = 'INSERT' THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR INSERT WITH CHECK (public.has_permission(auth.uid(), %L, %L) AND %s)',
        rec.pol, rec.tbl, rec.res, rec.act, pred
      );
    ELSIF rec.cmd = 'UPDATE' THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR UPDATE USING (public.has_permission(auth.uid(), %L, %L) AND %s) WITH CHECK (public.has_permission(auth.uid(), %L, %L) AND %s)',
        rec.pol, rec.tbl, rec.res, rec.act, pred, rec.res, rec.act, pred
      );
    ELSIF rec.cmd = 'DELETE' THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR DELETE USING (public.has_permission(auth.uid(), %L, %L) AND %s)',
        rec.pol, rec.tbl, rec.res, rec.act, pred
      );
    END IF;
  END LOOP;
END $$;

-- ------------------------------------------------------------
-- 4) Commission rules: general rules stay shared, branch-specific
--    rules are visible only to their own branch.
-- ------------------------------------------------------------
ALTER TABLE public.commission_rules
  ADD COLUMN IF NOT EXISTS branch_id uuid REFERENCES public.branches(id);
CREATE INDEX IF NOT EXISTS idx_commission_rules_branch_id ON public.commission_rules(branch_id);

DROP POLICY IF EXISTS "staff_select_all_commission_rules" ON public.commission_rules;
CREATE POLICY "staff_select_all_commission_rules"
  ON public.commission_rules FOR SELECT
  USING (
    public.has_permission(auth.uid(), 'commission_rules', 'read')
    AND (
      branch_id IS NULL
      OR public.is_super_admin(auth.uid())
      OR branch_id = public.get_user_branch_id(auth.uid())
    )
  );

-- ------------------------------------------------------------
-- 5) Allow the same customer / VIN / booking slot across branches
-- ------------------------------------------------------------
DO $$
DECLARE c text;
BEGIN
  SELECT conname INTO c
    FROM pg_constraint
   WHERE conrelid = 'public.customers'::regclass
     AND contype = 'u'
     AND conkey = ARRAY[(SELECT attnum FROM pg_attribute WHERE attrelid = 'public.customers'::regclass AND attname = 'phone')::smallint];
  IF c IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.customers DROP CONSTRAINT %I', c);
  END IF;
END $$;
DROP INDEX IF EXISTS public.customers_phone_key;
CREATE UNIQUE INDEX IF NOT EXISTS customers_branch_phone_unique
  ON public.customers (branch_id, lower(btrim(phone)))
  WHERE branch_id IS NOT NULL;

DROP INDEX IF EXISTS public.vehicles_vin_unique;
CREATE UNIQUE INDEX IF NOT EXISTS vehicles_branch_vin_unique
  ON public.vehicles (branch_id, lower(regexp_replace(btrim(vin), '[\s-]', '', 'g')))
  WHERE branch_id IS NOT NULL;

DROP INDEX IF EXISTS public.uniq_booking_active_slot;
CREATE UNIQUE INDEX IF NOT EXISTS uniq_booking_active_slot
  ON public.bookings (branch_id, service_id, preferred_date, preferred_time)
  WHERE status NOT IN ('cancelled', 'no_show') AND branch_id IS NOT NULL;
