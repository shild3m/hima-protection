-- 074: Let the super admin choose the branch for stock additions,
-- deductions and waste without overloading the existing RPC signature.
-- Branch users remain restricted to their own branch. Existing movements,
-- expenses and audit entries keep their historical values.

BEGIN;

CREATE INDEX IF NOT EXISTS inventory_transactions_material_branch_created_idx
  ON public.inventory_transactions (material_id, branch_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.record_stock_adjustment_branch(
  p_material_id uuid,
  p_quantity numeric,
  p_direction text,
  p_notes text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_branch_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_is_super_admin boolean := public.is_super_admin(v_caller_id);
  v_material record;
  v_branch uuid;
  v_branch_name text;
  v_stock numeric;
  v_reserved numeric;
  v_available numeric;
  v_remaining numeric;
  v_adjusted_qty numeric;
  v_tx_id uuid;
  v_existing_branch uuid;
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
    RETURN jsonb_build_object('success', false, 'error', 'ليس لديك صلاحية لتعديل المخزون');
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 OR p_direction IS NULL OR p_direction NOT IN ('in', 'out') THEN
    RETURN jsonb_build_object('success', false, 'error', 'بيانات تعديل المخزون غير صحيحة');
  END IF;

  IF NOT v_is_super_admin THEN
    IF p_branch_id IS NOT NULL AND p_branch_id IS DISTINCT FROM public.get_user_branch_id(v_caller_id) THEN
      RETURN jsonb_build_object('success', false, 'error', 'لا يمكنك تعديل مخزون فرع آخر');
    END IF;
    v_branch := public.get_user_branch_id(v_caller_id);
  ELSE
    v_branch := p_branch_id;
  END IF;

  IF v_branch IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'اختر الفرع أولاً');
  END IF;

  SELECT name INTO v_branch_name
  FROM public.branches
  WHERE id = v_branch AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'الفرع غير موجود أو غير مفعّل');
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT id, branch_id INTO v_tx_id, v_existing_branch
    FROM public.inventory_transactions
    WHERE idempotency_key = p_idempotency_key
      AND created_by = v_caller_id;
    IF v_tx_id IS NOT NULL THEN
      IF v_existing_branch IS DISTINCT FROM v_branch THEN
        RETURN jsonb_build_object('success', false, 'error', 'مفتاح العملية مستخدم لفرع آخر');
      END IF;
      RETURN jsonb_build_object('success', true, 'transaction_id', v_tx_id, 'duplicate', true, 'branch_id', v_branch, 'branch_name', v_branch_name);
    END IF;
  END IF;

  SELECT id, name, min_stock, is_active, branch_id
  INTO v_material
  FROM public.materials
  WHERE id = p_material_id
  FOR UPDATE;

  IF v_material IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'المادة غير موجودة');
  END IF;

  IF NOT v_material.is_active THEN
    RETURN jsonb_build_object('success', false, 'error', 'المادة غير مفعّلة');
  END IF;

  v_stock := public.lock_material_stock(p_material_id, v_branch);

  SELECT COALESCE(SUM(ir.quantity), 0)
  INTO v_reserved
  FROM public.inventory_reservations ir
  LEFT JOIN public.bookings b ON b.id = ir.booking_id
  WHERE ir.material_id = p_material_id
    AND ir.status = 'reserved'
    AND (b.id IS NULL OR b.branch_id = v_branch);

  v_available := v_stock - v_reserved;
  v_remaining := v_stock + (CASE WHEN p_direction = 'in' THEN p_quantity ELSE -p_quantity END);

  IF p_direction = 'out' AND v_available < p_quantity THEN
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
    jsonb_build_object(
      'material_id', p_material_id,
      'material_name', v_material.name,
      'quantity', p_quantity,
      'direction', p_direction,
      'remaining_stock', v_remaining,
      'reserved_stock', v_reserved,
      'notes', p_notes,
      'branch_id', v_branch,
      'branch_name', v_branch_name
    ),
    v_branch
  );

  IF v_remaining <= v_material.min_stock THEN
    INSERT INTO public.notifications (user_id, type, title, message, reference_type, reference_id, branch_id)
    SELECT DISTINCT s.user_id, 'low_stock', 'تنبيه: مخزون منخفض',
      'المادة ' || v_material.name || ' في ' || v_branch_name || ' مخزونها ' || v_remaining,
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
    'material_name', v_material.name,
    'quantity_adjusted', p_quantity,
    'direction', p_direction,
    'remaining_stock', v_remaining,
    'available_stock', v_remaining - v_reserved,
    'branch_id', v_branch,
    'branch_name', v_branch_name
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_stock_adjustment_branch(uuid, numeric, text, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_stock_adjustment_branch(uuid, numeric, text, text, text, uuid) TO authenticated, service_role;

COMMIT;
