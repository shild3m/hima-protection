-- 073: Link inventory costs to expenses without adding purchases or suppliers.
-- Usage for customer services becomes service cost, waste becomes waste cost,
-- and manual internal deductions become operating expenses. Inventory
-- corrections remain stock corrections only.

BEGIN;

-- 1) Cost is stored on every movement at the time it happens.
ALTER TABLE public.inventory_transactions
  ADD COLUMN IF NOT EXISTS unit_cost numeric NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  ADD COLUMN IF NOT EXISTS total_cost numeric NOT NULL DEFAULT 0 CHECK (total_cost >= 0),
  ADD COLUMN IF NOT EXISTS expense_id uuid REFERENCES public.expenses(id) ON DELETE SET NULL;

-- 2) Expenses can point back to the inventory movement that created them.
ALTER TABLE public.expenses
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS source_type text,
  ADD COLUMN IF NOT EXISTS source_id uuid,
  ADD COLUMN IF NOT EXISTS inventory_transaction_id uuid REFERENCES public.inventory_transactions(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS expenses_inventory_transaction_id_idx
  ON public.expenses (inventory_transaction_id);

CREATE INDEX IF NOT EXISTS expenses_source_idx
  ON public.expenses (source_type, source_id);

-- 3) Automatic expense creation from inventory movements.
CREATE OR REPLACE FUNCTION public.create_expense_from_inventory_transaction()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_material record;
  v_unit_cost numeric;
  v_total_cost numeric;
  v_category text;
  v_title text;
  v_notes text := COALESCE(NEW.notes, '');
  v_expense_id uuid;
BEGIN
  SELECT id, name, cost_per_unit
  INTO v_material
  FROM public.materials
  WHERE id = NEW.material_id;

  IF v_material IS NULL THEN
    RETURN NEW;
  END IF;

  v_unit_cost := COALESCE(NULLIF(NEW.unit_cost, 0), v_material.cost_per_unit, 0);
  v_total_cost := ABS(NEW.quantity) * v_unit_cost;

  UPDATE public.inventory_transactions
  SET unit_cost = v_unit_cost,
      total_cost = v_total_cost
  WHERE id = NEW.id;

  IF v_total_cost <= 0 THEN
    RETURN NEW;
  END IF;

  IF NEW.type = 'usage' THEN
    v_category := 'service_material';
    v_title := 'تكلفة مواد خدمة: ' || v_material.name;
  ELSIF NEW.type = 'adjustment' AND NEW.quantity < 0 THEN
    IF v_notes LIKE '[مواد تالفة]%' THEN
      v_category := 'waste';
      v_title := 'تلف مادة: ' || v_material.name;
    ELSIF v_notes LIKE '[مصروف داخلي]%' THEN
      v_category := 'operating_inventory';
      v_title := 'استخدام مواد داخلي: ' || v_material.name;
    ELSE
      -- Plain stock corrections must not become expenses automatically.
      RETURN NEW;
    END IF;
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.expenses (
    title,
    amount,
    expense_date,
    notes,
    created_by,
    branch_id,
    category,
    source_type,
    source_id,
    inventory_transaction_id
  ) VALUES (
    v_title,
    v_total_cost,
    COALESCE(NEW.created_at::date, CURRENT_DATE),
    NEW.notes,
    NEW.created_by,
    NEW.branch_id,
    v_category,
    'inventory_transaction',
    NEW.id,
    NEW.id
  )
  RETURNING id INTO v_expense_id;

  UPDATE public.inventory_transactions
  SET expense_id = v_expense_id
  WHERE id = NEW.id;

  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, new_values, branch_id)
  VALUES (
    NEW.created_by,
    'expense_created',
    'expenses',
    v_expense_id,
    jsonb_build_object(
      'title', v_title,
      'amount', v_total_cost,
      'category', v_category,
      'source_type', 'inventory_transaction',
      'inventory_transaction_id', NEW.id
    ),
    NEW.branch_id
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS inventory_transaction_create_expense ON public.inventory_transactions;
CREATE TRIGGER inventory_transaction_create_expense
AFTER INSERT ON public.inventory_transactions
FOR EACH ROW
EXECUTE FUNCTION public.create_expense_from_inventory_transaction();

REVOKE ALL ON FUNCTION public.create_expense_from_inventory_transaction() FROM PUBLIC, anon;

COMMIT;
