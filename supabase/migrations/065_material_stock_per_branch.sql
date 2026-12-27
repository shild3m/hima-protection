-- ------------------------------------------------------------
-- 1) purchases / purchase_items: skipped on purpose.
--    This install has no phase-16 purchase tables, so their branch
--    columns and policies are added by a later migration if/when
--    those tables are created.
-- ------------------------------------------------------------

-- ------------------------------------------------------------
-- 2) material_stocks: the real per-branch balance
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.material_stocks (
  material_id    uuid NOT NULL REFERENCES public.materials(id) ON DELETE CASCADE,
  branch_id      uuid NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  current_stock  numeric NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (material_id, branch_id)
);

CREATE INDEX IF NOT EXISTS idx_material_stocks_branch_id ON public.material_stocks(branch_id);

-- Backfill: the existing balance belongs to the material's home branch.
INSERT INTO public.material_stocks (material_id, branch_id, current_stock)
SELECT m.id, m.branch_id, m.current_stock
FROM public.materials m
WHERE m.branch_id IS NOT NULL
ON CONFLICT (material_id, branch_id) DO NOTHING;

DO $$
DECLARE v_default uuid;
BEGIN
  SELECT id INTO v_default FROM public.branches WHERE is_active = true ORDER BY created_at LIMIT 1;
  IF v_default IS NULL THEN RETURN; END IF;
  INSERT INTO public.material_stocks (material_id, branch_id, current_stock)
  SELECT m.id, v_default, m.current_stock
  FROM public.materials m
  WHERE NOT EXISTS (
    SELECT 1 FROM public.material_stocks ms
    WHERE ms.material_id = m.id AND ms.branch_id = v_default
  )
  ON CONFLICT (material_id, branch_id) DO NOTHING;
END $$;

-- ------------------------------------------------------------
-- 3) Stock helpers
-- ------------------------------------------------------------

-- Can this user touch rows of p_branch_id? (NULL branch = shared/global row.)
CREATE OR REPLACE FUNCTION public.can_access_branch(p_user_id uuid, p_branch_id uuid)
RETURNS boolean
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_user_id IS NULL
      OR p_branch_id IS NULL
      OR public.is_super_admin(p_user_id)
      OR p_branch_id = public.get_user_branch_id(p_user_id);
$$;

-- Plain read (no lock).
CREATE OR REPLACE FUNCTION public.get_material_stock(p_material_id uuid, p_branch_id uuid)
RETURNS numeric
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT ms.current_stock FROM public.material_stocks ms
      WHERE ms.material_id = p_material_id AND ms.branch_id = p_branch_id),
    0
  );
$$;

-- Locks (creating it on first use) the branch stock row and returns the
-- quantity, so concurrent stock operations serialise on that row.
CREATE OR REPLACE FUNCTION public.lock_material_stock(p_material_id uuid, p_branch_id uuid)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stock numeric;
BEGIN
  IF p_material_id IS NULL OR p_branch_id IS NULL THEN
    RETURN 0;
  END IF;

  INSERT INTO public.material_stocks (material_id, branch_id, current_stock)
  VALUES (p_material_id, p_branch_id, 0)
  ON CONFLICT (material_id, branch_id)
  DO UPDATE SET updated_at = now()
  RETURNING current_stock INTO v_stock;

  RETURN v_stock;
END;
$$;

-- Applies a delta to the branch balance (upsert, never below zero).
CREATE OR REPLACE FUNCTION public.add_material_stock(
  p_material_id uuid,
  p_branch_id uuid,
  p_delta numeric
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_stock numeric;
BEGIN
  IF p_material_id IS NULL OR p_branch_id IS NULL THEN
    RETURN 0;
  END IF;

  INSERT INTO public.material_stocks (material_id, branch_id, current_stock)
  VALUES (p_material_id, p_branch_id, GREATEST(COALESCE(p_delta, 0), 0))
  ON CONFLICT (material_id, branch_id)
  DO UPDATE
    SET current_stock = GREATEST(material_stocks.current_stock + COALESCE(p_delta, 0), 0),
        updated_at = now()
  RETURNING current_stock INTO v_stock;

  RETURN v_stock;
END;
$$;

-- Keep materials.current_stock = SUM(branch balances) so old read-only code
-- still sees a correct total.
CREATE OR REPLACE FUNCTION public.sync_material_total_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_material uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_material := OLD.material_id;
  ELSE
    v_material := NEW.material_id;
  END IF;

  UPDATE public.materials m
  SET current_stock = COALESCE(
        (SELECT SUM(ms.current_stock) FROM public.material_stocks ms
          WHERE ms.material_id = v_material),
        0
      ),
      updated_at = now()
  WHERE m.id = v_material;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_material_total_stock ON public.material_stocks;
CREATE TRIGGER trg_sync_material_total_stock
  AFTER INSERT OR UPDATE OR DELETE ON public.material_stocks
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_material_total_stock();

-- ------------------------------------------------------------
-- 4) RLS on material_stocks (branch users see their own balance only)
-- ------------------------------------------------------------
ALTER TABLE public.material_stocks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS staff_select_material_stocks ON public.material_stocks;
CREATE POLICY staff_select_material_stocks
  ON public.material_stocks FOR SELECT
  USING (
    (
      public.has_permission(auth.uid(), 'inventory', 'read')
      OR public.has_permission(auth.uid(), 'materials', 'read')
    )
    AND (
      public.is_super_admin(auth.uid())
      OR branch_id = public.get_user_branch_id(auth.uid())
    )
  );

-- ------------------------------------------------------------
-- 5) Purchases policies: skipped (no purchases table in this install).
-- ------------------------------------------------------------

-- ------------------------------------------------------------
-- 6) Inventory RPCs, branch aware
-- ------------------------------------------------------------

-- 6.1 Reserve materials for a booking (branch = booking branch).
CREATE OR REPLACE FUNCTION public.reserve_booking_materials(
  p_booking_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_booking_status text;
  v_vehicle_size text;
  v_branch uuid;
  v_req record;
  v_material record;
  v_existing record;
  v_other_reserved numeric;
  v_consumed numeric;
  v_needed numeric;
  v_stock numeric;
  v_available numeric;
  v_shortages jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.has_permission(v_caller_id, 'bookings', 'update') THEN
    RETURN jsonb_build_object('success', false, 'error', 'ليس لديك صلاحية تحديث الحجوزات');
  END IF;

  SELECT b.status, b.branch_id, COALESCE(v.size, 'medium')
  INTO v_booking_status, v_branch, v_vehicle_size
  FROM public.bookings b
  LEFT JOIN public.vehicles v ON v.id = b.vehicle_id
  WHERE b.id = p_booking_id
  FOR UPDATE OF b;

  IF v_booking_status IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'الحجز غير موجود');
  END IF;

  IF NOT public.can_access_branch(v_caller_id, v_branch) THEN
    RETURN jsonb_build_object('success', false, 'error', 'الحجز غير موجود في فرعك');
  END IF;

  -- First pass: lock and validate every required material before changing any
  -- reservation row. This prevents partial reservations on a shortage.
  FOR v_req IN
    WITH requested_services AS (
      SELECT b.service_id, 1::numeric AS service_quantity
      FROM public.bookings b
      WHERE b.id = p_booking_id
        AND b.service_id IS NOT NULL
      UNION ALL
      SELECT bi.service_id, bi.quantity::numeric
      FROM public.booking_items bi
      WHERE bi.booking_id = p_booking_id
    )
    SELECT sm.material_id,
           SUM(
             rs.service_quantity * CASE v_vehicle_size
               WHEN 'small' THEN COALESCE(sm.qty_small, sm.expected_quantity, 0)
               WHEN 'large' THEN COALESCE(sm.qty_large, sm.expected_quantity, 0)
               ELSE COALESCE(sm.qty_medium, sm.expected_quantity, 0)
             END
           ) AS required_quantity
    FROM requested_services rs
    JOIN public.service_materials sm ON sm.service_id = rs.service_id
    GROUP BY sm.material_id
    HAVING SUM(
      rs.service_quantity * CASE v_vehicle_size
        WHEN 'small' THEN COALESCE(sm.qty_small, sm.expected_quantity, 0)
        WHEN 'large' THEN COALESCE(sm.qty_large, sm.expected_quantity, 0)
        ELSE COALESCE(sm.qty_medium, sm.expected_quantity, 0)
      END
    ) > 0
    ORDER BY sm.material_id
  LOOP
    -- Net amount already consumed for this booking (usage is negative and
    -- returns are positive), including invoices issued earlier.
    SELECT COALESCE(-SUM(it.quantity), 0)
    INTO v_consumed
    FROM public.inventory_transactions it
    WHERE it.booking_id = p_booking_id
      AND it.material_id = v_req.material_id
      AND it.type IN ('usage', 'return');

    IF v_consumed >= v_req.required_quantity THEN
      CONTINUE;
    END IF;

    v_needed := v_req.required_quantity - GREATEST(v_consumed, 0);

    SELECT id, name, unit, is_active
    INTO v_material
    FROM public.materials
    WHERE id = v_req.material_id
    FOR UPDATE;

    v_stock := public.lock_material_stock(v_req.material_id, v_branch);

    -- Units reserved by other bookings of the SAME branch only.
    SELECT COALESCE(SUM(ir.quantity), 0)
    INTO v_other_reserved
    FROM public.inventory_reservations ir
    JOIN public.bookings b2 ON b2.id = ir.booking_id
    WHERE ir.material_id = v_req.material_id
      AND ir.status = 'reserved'
      AND ir.booking_id <> p_booking_id
      AND b2.branch_id = v_branch;

    v_available := v_stock - v_other_reserved;

    IF v_material IS NULL OR NOT v_material.is_active OR v_available < v_needed THEN
      v_shortages := v_shortages || jsonb_build_array(jsonb_build_object(
        'material_id', v_req.material_id,
        'name', COALESCE(v_material.name, 'مادة غير موجودة'),
        'unit', COALESCE(v_material.unit, ''),
        'required', v_needed,
        'available', GREATEST(v_available, 0)
      ));
    END IF;
  END LOOP;

  IF jsonb_array_length(v_shortages) > 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'المخزون غير كافٍ للمواد المطلوبة',
      'shortages', v_shortages
    );
  END IF;

  -- Second pass: create or update the active reservation rows.
  FOR v_req IN
    WITH requested_services AS (
      SELECT b.service_id, 1::numeric AS service_quantity
      FROM public.bookings b
      WHERE b.id = p_booking_id
        AND b.service_id IS NOT NULL
      UNION ALL
      SELECT bi.service_id, bi.quantity::numeric
      FROM public.booking_items bi
      WHERE bi.booking_id = p_booking_id
    )
    SELECT sm.material_id,
           SUM(
             rs.service_quantity * CASE v_vehicle_size
               WHEN 'small' THEN COALESCE(sm.qty_small, sm.expected_quantity, 0)
               WHEN 'large' THEN COALESCE(sm.qty_large, sm.expected_quantity, 0)
               ELSE COALESCE(sm.qty_medium, sm.expected_quantity, 0)
             END
           ) AS required_quantity
    FROM requested_services rs
    JOIN public.service_materials sm ON sm.service_id = rs.service_id
    GROUP BY sm.material_id
    HAVING SUM(
      rs.service_quantity * CASE v_vehicle_size
        WHEN 'small' THEN COALESCE(sm.qty_small, sm.expected_quantity, 0)
        WHEN 'large' THEN COALESCE(sm.qty_large, sm.expected_quantity, 0)
        ELSE COALESCE(sm.qty_medium, sm.expected_quantity, 0)
      END
    ) > 0
    ORDER BY sm.material_id
  LOOP
    SELECT COALESCE(-SUM(it.quantity), 0)
    INTO v_consumed
    FROM public.inventory_transactions it
    WHERE it.booking_id = p_booking_id
      AND it.material_id = v_req.material_id
      AND it.type IN ('usage', 'return');

    IF v_consumed >= v_req.required_quantity THEN
      CONTINUE;
    END IF;

    v_needed := v_req.required_quantity - GREATEST(v_consumed, 0);

    SELECT id, status, quantity
    INTO v_existing
    FROM public.inventory_reservations
    WHERE booking_id = p_booking_id
      AND material_id = v_req.material_id
      AND status IN ('reserved', 'consumed')
    ORDER BY reserved_at DESC
    LIMIT 1
    FOR UPDATE;

    -- A consumed reservation is already fulfilled; do not reserve it again
    -- when the booking moves from in_progress to completed.
    IF v_existing.status = 'consumed' THEN
      CONTINUE;
    END IF;

    IF v_existing.id IS NULL THEN
      INSERT INTO public.inventory_reservations (
        booking_id, material_id, quantity, status, created_by
      ) VALUES (
        p_booking_id, v_req.material_id, v_needed, 'reserved', v_caller_id
      );
    ELSE
      UPDATE public.inventory_reservations
      SET quantity = v_needed,
          reserved_at = now(),
          created_by = v_caller_id
      WHERE id = v_existing.id;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('success', true, 'status', 'reserved');
END;
$$;

-- 6.2 Release reservations of a booking (branch guard only).
CREATE OR REPLACE FUNCTION public.release_booking_materials(
  p_booking_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_branch uuid;
  v_count integer;
BEGIN
  IF NOT public.has_permission(v_caller_id, 'bookings', 'update') THEN
    RETURN jsonb_build_object('success', false, 'error', 'ليس لديك صلاحية تحديث الحجوزات');
  END IF;

  SELECT b.branch_id INTO v_branch
  FROM public.bookings b
  WHERE b.id = p_booking_id;

  IF v_branch IS NOT NULL AND NOT public.can_access_branch(v_caller_id, v_branch) THEN
    RETURN jsonb_build_object('success', false, 'error', 'الحجز غير موجود في فرعك');
  END IF;

  UPDATE public.inventory_reservations
  SET status = 'released', released_at = now()
  WHERE booking_id = p_booking_id
    AND status = 'reserved';

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN jsonb_build_object('success', true, 'released', v_count);
END;
$$;

-- 6.3 Consumption helper: deduct from the invoice's branch balance.
CREATE OR REPLACE FUNCTION public.consume_booking_invoice_materials(
  p_invoice_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invoice record;
  v_branch uuid;
  v_booking_status text;
  v_vehicle_size text;
  v_req record;
  v_material record;
  v_booking_id uuid;
  v_vehicle_id uuid;
  v_existing_tx uuid;
  v_reservation record;
  v_other_reserved numeric;
  v_stock numeric;
  v_available numeric;
  v_materials jsonb := '[]'::jsonb;
  v_key text;
BEGIN
  SELECT i.id, i.booking_id, i.vehicle_id, i.branch_id
  INTO v_invoice
  FROM public.invoices i
  WHERE i.id = p_invoice_id
  FOR UPDATE;

  IF v_invoice IS NULL OR v_invoice.booking_id IS NULL THEN
    RETURN jsonb_build_object('success', true, 'materials', v_materials);
  END IF;

  v_booking_id := v_invoice.booking_id;
  v_vehicle_id := v_invoice.vehicle_id;

  v_branch := COALESCE(
    v_invoice.branch_id,
    (SELECT b.branch_id FROM public.bookings b WHERE b.id = v_booking_id)
  );
  IF v_branch IS NULL THEN
    SELECT id INTO v_branch FROM public.branches WHERE is_active = true ORDER BY created_at LIMIT 1;
  END IF;

  IF NOT public.can_access_branch(auth.uid(), v_branch) THEN
    RETURN jsonb_build_object('success', false, 'error', 'الفاتورة غير موجودة في فرعك');
  END IF;

  SELECT b.status
  INTO v_booking_status
  FROM public.bookings b
  WHERE b.id = v_booking_id;

  -- The service has not been completed yet: keep the reservation active and
  -- do not touch the physical stock.
  IF v_booking_status IS DISTINCT FROM 'completed' THEN
    RETURN jsonb_build_object(
      'success', true,
      'deferred', true,
      'materials', v_materials
    );
  END IF;

  SELECT COALESCE(v.size, 'medium')
  INTO v_vehicle_size
  FROM public.bookings b
  LEFT JOIN public.vehicles v ON v.id = COALESCE(v_vehicle_id, b.vehicle_id)
  WHERE b.id = v_booking_id;

  FOR v_req IN
    SELECT sm.material_id,
           SUM(
             ii.quantity * CASE v_vehicle_size
               WHEN 'small' THEN COALESCE(sm.qty_small, sm.expected_quantity, 0)
               WHEN 'large' THEN COALESCE(sm.qty_large, sm.expected_quantity, 0)
               ELSE COALESCE(sm.qty_medium, sm.expected_quantity, 0)
             END
           ) AS required_quantity
    FROM public.invoice_items ii
    JOIN public.service_materials sm ON sm.service_id = ii.service_id
    WHERE ii.invoice_id = p_invoice_id
      AND ii.service_id IS NOT NULL
    GROUP BY sm.material_id
    HAVING SUM(
      ii.quantity * CASE v_vehicle_size
        WHEN 'small' THEN COALESCE(sm.qty_small, sm.expected_quantity, 0)
        WHEN 'large' THEN COALESCE(sm.qty_large, sm.expected_quantity, 0)
        ELSE COALESCE(sm.qty_medium, sm.expected_quantity, 0)
      END
    ) > 0
    ORDER BY sm.material_id
  LOOP
    v_key := 'invoice_' || p_invoice_id::text || '_' || v_req.material_id::text;

    -- Backward compatibility: old exports used export_<invoice>_<material>.
    SELECT id INTO v_existing_tx
    FROM public.inventory_transactions
    WHERE idempotency_key IN (
      v_key,
      'export_' || p_invoice_id::text || '_' || v_req.material_id::text
    )
    LIMIT 1;

    SELECT id, name, unit, is_active
    INTO v_material
    FROM public.materials
    WHERE id = v_req.material_id
    FOR UPDATE;

    IF v_existing_tx IS NOT NULL THEN
      UPDATE public.inventory_reservations
      SET status = 'consumed', invoice_id = p_invoice_id, consumed_at = COALESCE(consumed_at, now())
      WHERE booking_id = v_booking_id
        AND material_id = v_req.material_id
        AND status = 'reserved';

      v_materials := v_materials || jsonb_build_array(jsonb_build_object(
        'material_id', v_req.material_id,
        'name', COALESCE(v_material.name, 'مادة'),
        'unit', COALESCE(v_material.unit, ''),
        'quantity', v_req.required_quantity,
        'duplicate', true
      ));
      CONTINUE;
    END IF;

    v_stock := public.lock_material_stock(v_req.material_id, v_branch);

    -- Units reserved for other bookings of this branch are not available.
    SELECT COALESCE(SUM(ir.quantity), 0)
    INTO v_other_reserved
    FROM public.inventory_reservations ir
    JOIN public.bookings b2 ON b2.id = ir.booking_id
    WHERE ir.material_id = v_req.material_id
      AND ir.status = 'reserved'
      AND ir.booking_id <> v_booking_id
      AND b2.branch_id = v_branch;

    v_available := v_stock - v_other_reserved;

    IF v_material IS NULL OR NOT v_material.is_active
       OR v_available < v_req.required_quantity THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK|%|%|%',
        COALESCE(v_material.name, 'مادة غير موجودة'),
        v_req.required_quantity,
        GREATEST(v_available, 0);
    END IF;

    PERFORM public.add_material_stock(v_req.material_id, v_branch, -v_req.required_quantity);

    INSERT INTO public.inventory_transactions (
      material_id, quantity, type, reference_type, reference_id,
      vehicle_id, booking_id, notes, idempotency_key, created_by
    ) VALUES (
      v_req.material_id, -v_req.required_quantity, 'usage', 'invoice', p_invoice_id,
      v_vehicle_id, v_booking_id,
      'خصم تلقائي عند إكمال الخدمة', v_key, auth.uid()
    );

    SELECT id, quantity
    INTO v_reservation
    FROM public.inventory_reservations
    WHERE booking_id = v_booking_id
      AND material_id = v_req.material_id
      AND status = 'reserved'
    ORDER BY reserved_at DESC
    LIMIT 1
    FOR UPDATE;

    IF v_reservation.id IS NOT NULL THEN
      UPDATE public.inventory_reservations
      SET status = 'consumed', invoice_id = p_invoice_id, consumed_at = now()
      WHERE id = v_reservation.id;
    END IF;

    v_materials := v_materials || jsonb_build_array(jsonb_build_object(
      'material_id', v_req.material_id,
      'name', v_material.name,
      'unit', v_material.unit,
      'quantity', v_req.required_quantity
    ));
  END LOOP;

  RETURN jsonb_build_object('success', true, 'materials', v_materials);
END;
$$;

-- 6.4 Issue an invoice (branch guard only, consumption is delegated).
CREATE OR REPLACE FUNCTION public.issue_invoice_with_materials(
  p_invoice_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_invoice record;
  v_material_result jsonb;
BEGIN
  SELECT id, invoice_number, status, booking_id, branch_id
  INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id
  FOR UPDATE;

  IF v_invoice IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'الفاتورة غير موجودة');
  END IF;

  IF NOT public.can_access_branch(v_caller_id, v_invoice.branch_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'الفاتورة غير موجودة في فرعك');
  END IF;

  IF NOT public.has_permission(v_caller_id, 'invoices', 'update')
     AND NOT (
       v_invoice.booking_id IS NOT NULL
       AND public.has_permission(v_caller_id, 'bookings', 'update')
     ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'ليس لديك صلاحية إصدار الفواتير');
  END IF;

  IF v_invoice.status <> 'draft' THEN
    RETURN jsonb_build_object('success', false, 'error', 'يمكن إصدار الفواتير المسودة فقط');
  END IF;

  v_material_result := public.consume_booking_invoice_materials(p_invoice_id);

  UPDATE public.invoices
  SET status = 'issued', issued_at = now(), updated_at = now()
  WHERE id = p_invoice_id;

  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'invoice_number', v_invoice.invoice_number,
    'materials_deducted', v_material_result->'materials'
  );
END;
$$;

-- 6.5 Export an invoice (issue + consume + full payment).
CREATE OR REPLACE FUNCTION public.export_invoice_with_materials(
  p_invoice_id uuid,
  p_payment_method text,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_invoice record;
  v_material_result jsonb;
  v_payment_id uuid;
  v_key text := COALESCE(p_idempotency_key, 'export_' || p_invoice_id::text);
BEGIN
  IF NOT public.has_permission(v_caller_id, 'invoices', 'update')
     OR NOT public.has_permission(v_caller_id, 'payments', 'create')
     OR NOT public.has_permission(v_caller_id, 'inventory', 'usage') THEN
    RETURN jsonb_build_object('success', false, 'error', 'لا تملك الصلاحيات المطلوبة لتصدير الفاتورة');
  END IF;

  IF p_payment_method IS NULL
     OR p_payment_method NOT IN ('cash', 'card', 'bank_transfer', 'online', 'tabby', 'tamara') THEN
    RETURN jsonb_build_object('success', false, 'error', 'طريقة الدفع غير صحيحة');
  END IF;

  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id
  FOR UPDATE;

  IF v_invoice IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'الفاتورة غير موجودة');
  END IF;

  IF NOT public.can_access_branch(v_caller_id, v_invoice.branch_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'الفاتورة غير موجودة في فرعك');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.payments
    WHERE idempotency_key = v_key
      AND invoice_id = p_invoice_id
  ) THEN
    RETURN jsonb_build_object('success', true, 'duplicate', true, 'message', 'تم تصدير هذه الفاتورة مسبقاً');
  END IF;

  IF v_invoice.status <> 'draft' THEN
    RETURN jsonb_build_object('success', false, 'error', 'يمكن تصدير الفواتير المسودة فقط');
  END IF;

  UPDATE public.invoices
  SET status = 'issued', issued_at = now(), updated_at = now()
  WHERE id = p_invoice_id;

  v_material_result := public.consume_booking_invoice_materials(p_invoice_id);

  IF v_invoice.total <= 0 THEN
    RAISE EXCEPTION 'لا يمكن تسجيل دفعة لفاتورة قيمتها صفر';
  END IF;

  INSERT INTO public.payments (
    invoice_id, amount, payment_method, notes, idempotency_key, created_by
  ) VALUES (
    p_invoice_id, v_invoice.total, p_payment_method,
    'دفع تلقائي عند تصدير الفاتورة', v_key, v_caller_id
  )
  RETURNING id INTO v_payment_id;

  UPDATE public.invoices
  SET paid_amount = total, status = 'paid', updated_at = now()
  WHERE id = p_invoice_id;

  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, new_values, branch_id)
  VALUES (
    v_caller_id, 'invoice_exported', 'invoices', p_invoice_id,
    jsonb_build_object(
      'invoice_number', v_invoice.invoice_number,
      'total', v_invoice.total,
      'payment_method', p_payment_method,
      'payment_id', v_payment_id,
      'materials_deducted', v_material_result->'materials'
    ),
    v_invoice.branch_id
  );

  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'invoice_number', v_invoice.invoice_number,
    'total', v_invoice.total,
    'payment_id', v_payment_id,
    'payment_method', p_payment_method,
    'new_status', 'paid',
    'materials_deducted', v_material_result->'materials'
  );
END;
$$;

-- 6.6 Cancel an issued invoice and return its materials to the branch balance.
CREATE OR REPLACE FUNCTION public.cancel_invoice_with_materials(
  p_invoice_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_invoice record;
  v_branch uuid;
  v_booking_status text;
  v_tx record;
  v_material record;
  v_return_key text;
  v_returned jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.has_permission(v_caller_id, 'invoices', 'update') THEN
    RETURN jsonb_build_object('success', false, 'error', 'ليس لديك صلاحية إلغاء الفواتير');
  END IF;

  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id
  FOR UPDATE;

  IF v_invoice IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'الفاتورة غير موجودة');
  END IF;

  IF NOT public.can_access_branch(v_caller_id, v_invoice.branch_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'الفاتورة غير موجودة في فرعك');
  END IF;

  IF v_invoice.status NOT IN ('draft', 'issued') THEN
    RETURN jsonb_build_object('success', false, 'error', 'لا يمكن إلغاء هذه الفاتورة');
  END IF;

  IF v_invoice.paid_amount > 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'لا يمكن إلغاء فاتورة مدفوعة جزئيًا');
  END IF;

  v_branch := v_invoice.branch_id;
  IF v_branch IS NULL THEN
    SELECT id INTO v_branch FROM public.branches WHERE is_active = true ORDER BY created_at LIMIT 1;
  END IF;

  IF v_invoice.status = 'issued' THEN
    SELECT status INTO v_booking_status
    FROM public.bookings
    WHERE id = v_invoice.booking_id;

    IF v_booking_status IS DISTINCT FROM 'completed' THEN
      FOR v_tx IN
        SELECT it.*
        FROM public.inventory_transactions it
        WHERE it.reference_type = 'invoice'
          AND it.reference_id = p_invoice_id
          AND it.quantity < 0
          AND it.type = 'usage'
        ORDER BY it.created_at
      LOOP
        v_return_key := 'cancel_' || p_invoice_id::text || '_' || v_tx.material_id::text;

        IF EXISTS (
          SELECT 1 FROM public.inventory_transactions
          WHERE idempotency_key = v_return_key
        ) THEN
          CONTINUE;
        END IF;

        SELECT id, name, unit
        INTO v_material
        FROM public.materials
        WHERE id = v_tx.material_id
        FOR UPDATE;

        IF v_material IS NULL THEN
          CONTINUE;
        END IF;

        PERFORM public.add_material_stock(v_tx.material_id, v_branch, ABS(v_tx.quantity));

        INSERT INTO public.inventory_transactions (
          material_id, quantity, type, reference_type, reference_id,
          vehicle_id, booking_id, notes, idempotency_key, created_by
        ) VALUES (
          v_tx.material_id, ABS(v_tx.quantity), 'return', 'invoice', p_invoice_id,
          v_tx.vehicle_id, v_tx.booking_id,
          'إرجاع مواد عند إلغاء الفاتورة', v_return_key, v_caller_id
        );

        UPDATE public.inventory_reservations
        SET status = 'returned', invoice_id = p_invoice_id, returned_at = now()
        WHERE booking_id = v_tx.booking_id
          AND material_id = v_tx.material_id
          AND status = 'consumed';

        v_returned := v_returned || jsonb_build_array(jsonb_build_object(
          'material_id', v_tx.material_id,
          'quantity', ABS(v_tx.quantity)
        ));
      END LOOP;
    END IF;
  END IF;

  UPDATE public.invoices
  SET status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = v_caller_id,
      updated_at = now()
  WHERE id = p_invoice_id;

  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, new_values, branch_id)
  VALUES (
    v_caller_id, 'invoice_cancelled', 'invoices', p_invoice_id,
    jsonb_build_object(
      'previous_status', v_invoice.status,
      'booking_status', v_booking_status,
      'materials_returned', v_returned
    ),
    v_branch
  );

  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'new_status', 'cancelled',
    'materials_returned', v_returned
  );
END;
$$;

-- 6.7 Refund an invoice and return materials to the branch balance.
CREATE OR REPLACE FUNCTION public.refund_invoice_with_materials(
  p_invoice_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_invoice record;
  v_branch uuid;
  v_booking_status text;
  v_tx record;
  v_material record;
  v_return_key text;
  v_returned jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.has_permission(v_caller_id, 'invoices', 'update') THEN
    RETURN jsonb_build_object('success', false, 'error', 'ليس لديك صلاحية استرجاع الفواتير');
  END IF;

  SELECT * INTO v_invoice
  FROM public.invoices
  WHERE id = p_invoice_id
  FOR UPDATE;

  IF v_invoice IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'الفاتورة غير موجودة');
  END IF;

  IF NOT public.can_access_branch(v_caller_id, v_invoice.branch_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'الفاتورة غير موجودة في فرعك');
  END IF;

  IF v_invoice.status NOT IN ('paid', 'partially_paid') THEN
    RETURN jsonb_build_object('success', false, 'error', 'لا يمكن استرجاع هذه الفاتورة');
  END IF;

  v_branch := v_invoice.branch_id;
  IF v_branch IS NULL THEN
    SELECT id INTO v_branch FROM public.branches WHERE is_active = true ORDER BY created_at LIMIT 1;
  END IF;

  SELECT status INTO v_booking_status
  FROM public.bookings
  WHERE id = v_invoice.booking_id;

  IF v_booking_status IS DISTINCT FROM 'completed' THEN
    FOR v_tx IN
      SELECT it.*
      FROM public.inventory_transactions it
      WHERE (
          (it.reference_type = 'invoice' AND it.reference_id = p_invoice_id)
          OR it.idempotency_key LIKE 'export_' || p_invoice_id::text || '_%'
        )
        AND it.quantity < 0
        AND it.type = 'usage'
      ORDER BY it.created_at
    LOOP
      v_return_key := 'refund_' || p_invoice_id::text || '_' || v_tx.material_id::text;

      IF EXISTS (
        SELECT 1 FROM public.inventory_transactions
        WHERE idempotency_key = v_return_key
      ) THEN
        CONTINUE;
      END IF;

      SELECT id, name, unit
      INTO v_material
      FROM public.materials
      WHERE id = v_tx.material_id
      FOR UPDATE;

      IF v_material IS NULL THEN
        CONTINUE;
      END IF;

      PERFORM public.add_material_stock(v_tx.material_id, v_branch, ABS(v_tx.quantity));

      INSERT INTO public.inventory_transactions (
        material_id, quantity, type, reference_type, reference_id,
        vehicle_id, booking_id, notes, idempotency_key, created_by
      ) VALUES (
        v_tx.material_id, ABS(v_tx.quantity), 'return', 'invoice', p_invoice_id,
        v_tx.vehicle_id, v_tx.booking_id,
        COALESCE(p_reason, 'إرجاع مواد عند استرجاع الفاتورة'), v_return_key, v_caller_id
      );

      UPDATE public.inventory_reservations
      SET status = 'returned', invoice_id = p_invoice_id, returned_at = now()
      WHERE booking_id = v_tx.booking_id
        AND material_id = v_tx.material_id
        AND status = 'consumed';

      v_returned := v_returned || jsonb_build_array(jsonb_build_object(
        'material_id', v_tx.material_id,
        'quantity', ABS(v_tx.quantity)
      ));
    END LOOP;
  END IF;

  UPDATE public.invoices
  SET status = 'refunded', notes = COALESCE(p_reason, notes), updated_at = now()
  WHERE id = p_invoice_id;

  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, new_values, branch_id)
  VALUES (
    v_caller_id, 'invoice_refunded', 'invoices', p_invoice_id,
    jsonb_build_object(
      'reason', p_reason,
      'previous_status', v_invoice.status,
      'materials_returned', v_returned,
      'booking_status', v_booking_status
    ),
    v_branch
  );

  RETURN jsonb_build_object(
    'success', true,
    'invoice_id', p_invoice_id,
    'new_status', 'refunded',
    'materials_returned', v_returned
  );
END;
$$;

-- 6.8 Availability for the inventory page, per branch.
--    p_branch_id = NULL means "the caller's branch" (all branches for super_admin).
DROP FUNCTION IF EXISTS public.get_inventory_availability();
CREATE OR REPLACE FUNCTION public.get_inventory_availability(
  p_branch_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  name text,
  sku text,
  unit text,
  current_stock numeric,
  reserved_stock numeric,
  available_stock numeric,
  min_stock numeric,
  is_active boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_branch uuid;
BEGIN
  IF NOT public.has_permission(auth.uid(), 'inventory', 'read') THEN
    RETURN;
  END IF;

  v_branch := COALESCE(
    p_branch_id,
    CASE WHEN public.is_super_admin(auth.uid())
      THEN NULL
      ELSE public.get_user_branch_id(auth.uid())
    END
  );

  RETURN QUERY
  SELECT m.id,
         m.name,
         m.sku,
         m.unit,
         COALESCE(ms.total_stock, 0)::numeric,
         COALESCE(ir.reserved_total, 0)::numeric,
         (COALESCE(ms.total_stock, 0) - COALESCE(ir.reserved_total, 0))::numeric,
         m.min_stock,
         m.is_active
  FROM public.materials m
  LEFT JOIN (
    SELECT s.material_id, SUM(s.current_stock) AS total_stock
    FROM public.material_stocks s
    WHERE v_branch IS NULL OR s.branch_id = v_branch
    GROUP BY s.material_id
  ) ms ON ms.material_id = m.id
  LEFT JOIN (
    SELECT r.material_id, SUM(r.quantity) AS reserved_total
    FROM public.inventory_reservations r
    LEFT JOIN public.bookings b ON b.id = r.booking_id
    WHERE r.status = 'reserved'
      AND (v_branch IS NULL OR b.branch_id = v_branch)
    GROUP BY r.material_id
  ) ir ON ir.material_id = m.id
  ORDER BY m.name;
END;
$$;

-- 6.9 Manual stock adjustment (add / remove / waste) on the caller's branch.
CREATE OR REPLACE FUNCTION public.record_stock_adjustment(
  p_material_id uuid,
  p_quantity numeric,
  p_direction text,
  p_notes text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_material record;
  v_branch uuid;
  v_stock numeric;
  v_reserved numeric;
  v_available numeric;
  v_remaining numeric;
  v_adjusted_qty numeric;
  v_tx_id uuid;
  v_is_waste boolean := COALESCE(p_notes, '') LIKE '[مواد تالفة]%';
BEGIN
  IF NOT (
    public.has_permission(v_caller_id, 'inventory', 'adjust')
    OR (
      public.has_permission(v_caller_id, 'inventory', 'waste')
      AND v_is_waste
      AND p_direction = 'out'
    )
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'No permission: inventory.adjust');
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 OR p_direction NOT IN ('in', 'out') THEN
    RETURN jsonb_build_object('success', false, 'error', 'بيانات تعديل المخزون غير صحيحة');
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_tx_id
    FROM public.inventory_transactions
    WHERE idempotency_key = p_idempotency_key;
    IF v_tx_id IS NOT NULL THEN
      RETURN jsonb_build_object('success', true, 'transaction_id', v_tx_id, 'duplicate', true);
    END IF;
  END IF;

  SELECT id, name, min_stock, is_active, branch_id
  INTO v_material
  FROM public.materials
  WHERE id = p_material_id
  FOR UPDATE;

  IF v_material IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Material not found');
  END IF;

  -- Branch users move stock in their own branch; the super admin works on the
  -- material's home branch (no branch picker yet).
  v_branch := COALESCE(
    public.get_user_branch_id(v_caller_id),
    v_material.branch_id,
    (SELECT id FROM public.branches WHERE is_active = true ORDER BY created_at LIMIT 1)
  );

  v_stock := public.lock_material_stock(p_material_id, v_branch);

  -- Units reserved by active bookings of this branch are not available.
  SELECT COALESCE(SUM(ir.quantity), 0)
  INTO v_reserved
  FROM public.inventory_reservations ir
  LEFT JOIN public.bookings b ON b.id = ir.booking_id
  WHERE ir.material_id = p_material_id
    AND ir.status = 'reserved'
    AND (b.id IS NULL OR b.branch_id = v_branch);

  v_available := v_stock - v_reserved;
  v_remaining := v_stock + (CASE WHEN p_direction = 'in' THEN p_quantity ELSE -p_quantity END);

  IF NOT v_material.is_active OR (p_direction = 'out' AND v_available < p_quantity) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Insufficient stock. Available: ' || GREATEST(v_available, 0) || ' of ' || v_material.name
    );
  END IF;

  v_adjusted_qty := CASE WHEN p_direction = 'in' THEN p_quantity ELSE -p_quantity END;

  PERFORM public.add_material_stock(p_material_id, v_branch, v_adjusted_qty);

  INSERT INTO public.inventory_transactions (
    material_id, quantity, type, notes, idempotency_key, created_by, branch_id
  ) VALUES (
    p_material_id, v_adjusted_qty, 'adjustment', p_notes, p_idempotency_key, v_caller_id, v_branch
  )
  RETURNING id INTO v_tx_id;

  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, new_values, branch_id)
  VALUES (
    v_caller_id, 'stock_adjustment', 'materials', p_material_id,
    jsonb_build_object('quantity', p_quantity, 'direction', p_direction,
                       'remaining_stock', v_remaining,
                       'reserved_stock', v_reserved, 'notes', p_notes),
    v_branch
  );

  IF v_remaining <= v_material.min_stock THEN
    INSERT INTO public.notifications (user_id, type, title, message, reference_type, reference_id, branch_id)
    SELECT DISTINCT s.user_id, 'low_stock', 'تنبيه: مخزون منخفض',
      'المادة ' || v_material.name || ' مخزونها ' || v_remaining,
      'materials', p_material_id, v_branch
    FROM public.staff s
    WHERE s.is_active = true
      AND (s.branch_id = v_branch OR s.branch_id IS NULL)
      AND EXISTS (
        SELECT 1
        FROM public.role_permissions rp
        JOIN public.permissions p ON rp.permission_id = p.id
        WHERE rp.role_id = s.role_id
          AND p.resource = 'inventory' AND p.action = 'read'
      )
    ON CONFLICT (type, reference_type, reference_id, user_id)
      WHERE reference_type IS NOT NULL AND reference_id IS NOT NULL
      DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'transaction_id', v_tx_id,
    'material_id', p_material_id,
    'quantity_adjusted', p_quantity,
    'direction', p_direction,
    'remaining_stock', v_remaining,
    'available_stock', v_remaining - v_reserved,
    'branch_id', v_branch
  );
END;
$$;

-- 6.10 Manual usage (deduct stock) on the caller's / booking's branch.
CREATE OR REPLACE FUNCTION public.record_inventory_usage(
  p_material_id uuid,
  p_quantity numeric,
  p_booking_id uuid DEFAULT NULL,
  p_service_id uuid DEFAULT NULL,
  p_vehicle_id uuid DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_material record;
  v_branch uuid;
  v_stock numeric;
  v_reserved numeric;
  v_available numeric;
  v_remaining numeric;
  v_tx_id uuid;
BEGIN
  IF NOT public.has_permission(v_caller_id, 'inventory', 'usage') THEN
    RETURN jsonb_build_object('success', false, 'error', 'No permission: inventory.usage');
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Quantity must be > 0');
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_tx_id
    FROM public.inventory_transactions
    WHERE idempotency_key = p_idempotency_key;
    IF v_tx_id IS NOT NULL THEN
      RETURN jsonb_build_object('success', true, 'transaction_id', v_tx_id, 'duplicate', true);
    END IF;
  END IF;

  SELECT id, name, unit, min_stock, is_active, branch_id
  INTO v_material
  FROM public.materials
  WHERE id = p_material_id
  FOR UPDATE;

  IF v_material IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Material not found');
  END IF;

  v_branch := COALESCE(
    public.get_user_branch_id(v_caller_id),
    (SELECT b.branch_id FROM public.bookings b WHERE b.id = p_booking_id),
    v_material.branch_id,
    (SELECT id FROM public.branches WHERE is_active = true ORDER BY created_at LIMIT 1)
  );

  v_stock := public.lock_material_stock(p_material_id, v_branch);

  -- Reservations of other bookings in this branch (optionally excluding the
  -- booking this usage belongs to) are not available.
  SELECT COALESCE(SUM(ir.quantity), 0)
  INTO v_reserved
  FROM public.inventory_reservations ir
  LEFT JOIN public.bookings b ON b.id = ir.booking_id
  WHERE ir.material_id = p_material_id
    AND ir.status = 'reserved'
    AND (b.id IS NULL OR b.branch_id = v_branch)
    AND (p_booking_id IS NULL OR ir.booking_id <> p_booking_id);

  v_available := v_stock - v_reserved;
  v_remaining := v_stock - p_quantity;

  IF NOT v_material.is_active OR v_available < p_quantity THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Insufficient stock. Available: ' || GREATEST(v_available, 0) || ' of ' || v_material.name
    );
  END IF;

  PERFORM public.add_material_stock(p_material_id, v_branch, -p_quantity);

  INSERT INTO public.inventory_transactions (
    material_id, quantity, type, reference_type, reference_id,
    vehicle_id, booking_id, service_id, notes, idempotency_key, created_by, branch_id
  ) VALUES (
    p_material_id, -p_quantity, 'usage', 'booking', p_booking_id,
    p_vehicle_id, p_booking_id, p_service_id, p_notes, p_idempotency_key, v_caller_id, v_branch
  )
  RETURNING id INTO v_tx_id;

  IF v_remaining <= v_material.min_stock THEN
    INSERT INTO public.notifications (user_id, type, title, message, reference_type, reference_id, branch_id)
    SELECT s.user_id, 'low_stock', 'تنبيه: مخزون منخفض',
      'المادة ' || v_material.name || ' مخزونها ' || v_remaining,
      'materials', p_material_id, v_branch
    FROM public.staff s
    WHERE s.is_active = true
      AND (s.branch_id = v_branch OR s.branch_id IS NULL)
      AND EXISTS (
        SELECT 1
        FROM public.role_permissions rp
        JOIN public.permissions p ON rp.permission_id = p.id
        WHERE rp.role_id = s.role_id
          AND p.resource = 'inventory' AND p.action = 'read'
      )
    ON CONFLICT (type, reference_type, reference_id, user_id)
      WHERE reference_type IS NOT NULL AND reference_id IS NOT NULL
      DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'transaction_id', v_tx_id,
    'material_id', p_material_id,
    'quantity_deducted', p_quantity,
    'remaining_stock', v_remaining,
    'branch_id', v_branch
  );
END;
$$;

-- ------------------------------------------------------------
-- 7) Purchase receiving, branch aware
-- ------------------------------------------------------------

-- 7.1 Receive a purchase created from JSONB items.
CREATE OR REPLACE FUNCTION public.receive_purchase(
  p_purchase_id     uuid,
  p_items           jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_purchase       record;
  v_branch         uuid;
  v_item           jsonb;
  v_total          numeric := 0;
  v_item_total     numeric;
  v_item_count     integer := 0;
  v_caller_id      uuid;
BEGIN
  v_caller_id := auth.uid();

  IF NOT public.has_permission(v_caller_id, 'purchases', 'receive') THEN
    RETURN jsonb_build_object('success', false, 'error', 'No permission: purchases.receive');
  END IF;

  SELECT * INTO v_purchase FROM public.purchases WHERE id = p_purchase_id FOR UPDATE;

  IF v_purchase IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Purchase order not found');
  END IF;

  IF NOT public.can_access_branch(v_caller_id, v_purchase.branch_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Purchase order not found');
  END IF;

  IF v_purchase.status != 'draft' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot receive purchase with status: ' || v_purchase.status || ' (must be draft)');
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'No items to receive');
  END IF;

  v_branch := COALESCE(
    v_purchase.branch_id,
    public.get_user_branch_id(v_caller_id),
    (SELECT id FROM public.branches WHERE is_active = true ORDER BY created_at LIMIT 1)
  );

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_total := (v_item->>'quantity')::numeric * (v_item->>'unit_cost')::numeric;
    v_total := v_total + v_item_total;
    v_item_count := v_item_count + 1;

    INSERT INTO public.purchase_items (purchase_id, material_id, quantity, unit_cost, total_cost, branch_id)
    VALUES (
      p_purchase_id, (v_item->>'material_id')::uuid,
      (v_item->>'quantity')::numeric, (v_item->>'unit_cost')::numeric, v_item_total, v_branch
    );

    INSERT INTO public.inventory_transactions (
      material_id, quantity, type, reference_type, reference_id, notes, created_by, branch_id
    ) VALUES (
      (v_item->>'material_id')::uuid, (v_item->>'quantity')::numeric,
      'purchase', 'purchase', p_purchase_id, 'Purchase received', v_caller_id, v_branch
    );

    PERFORM public.add_material_stock((v_item->>'material_id')::uuid, v_branch, (v_item->>'quantity')::numeric);

    UPDATE public.materials
    SET cost_per_unit = (v_item->>'unit_cost')::numeric,
        updated_at = now()
    WHERE id = (v_item->>'material_id')::uuid;
  END LOOP;

  UPDATE public.purchases
  SET status = 'received', total_amount = v_total, received_at = now(), updated_at = now()
  WHERE id = p_purchase_id;

  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, new_values, branch_id)
  VALUES (
    v_caller_id, 'purchase_received', 'purchases', p_purchase_id,
    jsonb_build_object('items_count', v_item_count, 'total_amount', v_total),
    v_branch
  );

  RETURN jsonb_build_object(
    'success', true, 'purchase_id', p_purchase_id,
    'items_count', v_item_count, 'total_amount', v_total
  );
END;
$$;

-- 7.2 Receive a purchase that already has purchase_items.
CREATE OR REPLACE FUNCTION public.receive_existing_purchase(
  p_purchase_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id  uuid;
  v_purchase   record;
  v_branch     uuid;
  v_item       record;
  v_total      numeric := 0;
  v_item_count integer := 0;
BEGIN
  v_caller_id := auth.uid();

  IF v_caller_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  IF NOT public.has_permission(v_caller_id, 'purchases', 'receive') THEN
    RETURN jsonb_build_object('success', false, 'error', 'No permission: purchases.receive');
  END IF;

  SELECT * INTO v_purchase FROM public.purchases WHERE id = p_purchase_id FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Purchase not found');
  END IF;

  IF NOT public.can_access_branch(v_caller_id, v_purchase.branch_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Purchase not found');
  END IF;

  IF v_purchase.status != 'draft' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot receive purchase with status: ' || v_purchase.status);
  END IF;

  v_branch := COALESCE(
    v_purchase.branch_id,
    public.get_user_branch_id(v_caller_id),
    (SELECT id FROM public.branches WHERE is_active = true ORDER BY created_at LIMIT 1)
  );

  FOR v_item IN
    SELECT pi.id, pi.material_id, pi.quantity, pi.unit_cost, m.name AS material_name
    FROM public.purchase_items pi
    JOIN public.materials m ON m.id = pi.material_id
    WHERE pi.purchase_id = p_purchase_id
  LOOP
    v_total := v_total + (v_item.quantity * v_item.unit_cost);
    v_item_count := v_item_count + 1;

    INSERT INTO public.inventory_transactions (
      material_id, quantity, type, reference_type, reference_id, notes, created_by, branch_id
    ) VALUES (
      v_item.material_id, v_item.quantity, 'purchase', 'purchase', p_purchase_id,
      'Purchase received', v_caller_id, v_branch
    );

    PERFORM public.add_material_stock(v_item.material_id, v_branch, v_item.quantity);

    UPDATE public.materials
    SET cost_per_unit = v_item.unit_cost,
        updated_at = now()
    WHERE id = v_item.material_id;
  END LOOP;

  IF v_item_count = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'No items in purchase');
  END IF;

  UPDATE public.purchases
  SET status = 'received',
      total_amount = v_total,
      received_at = now(),
      updated_at = now()
  WHERE id = p_purchase_id;

  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, new_values, branch_id)
  VALUES (
    v_caller_id, 'purchase_received', 'purchases', p_purchase_id,
    jsonb_build_object(
      'purchase_id', p_purchase_id,
      'supplier_id', v_purchase.supplier_id,
      'items_count', v_item_count,
      'total_amount', v_total
    ),
    v_branch
  );

  RETURN jsonb_build_object(
    'success', true,
    'purchase_id', p_purchase_id,
    'items_count', v_item_count,
    'total_amount', v_total
  );
END;
$$;

-- ------------------------------------------------------------
-- 8) Execution rights
-- ------------------------------------------------------------
REVOKE ALL ON FUNCTION public.can_access_branch(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_branch(uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_material_stock(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_material_stock(uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.lock_material_stock(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.lock_material_stock(uuid, uuid) TO service_role;

REVOKE ALL ON FUNCTION public.add_material_stock(uuid, uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_material_stock(uuid, uuid, numeric) TO service_role;

REVOKE ALL ON FUNCTION public.reserve_booking_materials(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_booking_materials(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.release_booking_materials(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.release_booking_materials(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.consume_booking_invoice_materials(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_booking_invoice_materials(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.issue_invoice_with_materials(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_invoice_with_materials(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.export_invoice_with_materials(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.export_invoice_with_materials(uuid, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.cancel_invoice_with_materials(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_invoice_with_materials(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.refund_invoice_with_materials(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refund_invoice_with_materials(uuid, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_inventory_availability(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_inventory_availability(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.record_stock_adjustment(uuid, numeric, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_stock_adjustment(uuid, numeric, text, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.record_inventory_usage(uuid, numeric, uuid, uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_inventory_usage(uuid, numeric, uuid, uuid, uuid, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.receive_purchase(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.receive_purchase(uuid, jsonb) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.receive_existing_purchase(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.receive_existing_purchase(uuid) TO authenticated, service_role;
