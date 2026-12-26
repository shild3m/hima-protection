-- Standalone permission: inventory.waste ("مواد تالفة" only).
--
-- A role can now record damaged materials WITHOUT getting inventory.adjust
-- (add/subtract), inventory.usage, or any other inventory control.
--
-- 1) Register the new permission so it shows up in the roles screen.
-- 2) Let record_stock_adjustment accept it, but ONLY for waste records:
--    direction must be 'out' and notes must carry the waste prefix that
--    recordWaste() writes ("[مواد تالفة] ..."). Regular adjustments still
--    require inventory.adjust, so a waste-only user cannot add stock or
--    make arbitrary deductions by calling the RPC directly.
--
-- Run this in the Supabase SQL editor.

INSERT INTO public.permissions (resource, action)
VALUES ('inventory', 'waste')
ON CONFLICT DO NOTHING;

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
  v_reserved numeric;
  v_available numeric;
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

  SELECT id, name, current_stock, min_stock, is_active
  INTO v_material
  FROM public.materials
  WHERE id = p_material_id
  FOR UPDATE;

  IF v_material IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Material not found');
  END IF;

  SELECT COALESCE(SUM(quantity), 0)
  INTO v_reserved
  FROM public.inventory_reservations
  WHERE material_id = p_material_id AND status = 'reserved';

  v_available := v_material.current_stock - v_reserved;

  IF NOT v_material.is_active OR (p_direction = 'out' AND v_available < p_quantity) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Insufficient stock. Available: ' || GREATEST(v_available, 0) || ' of ' || v_material.name
    );
  END IF;

  v_adjusted_qty := CASE WHEN p_direction = 'in' THEN p_quantity ELSE -p_quantity END;

  UPDATE public.materials
  SET current_stock = current_stock + v_adjusted_qty, updated_at = now()
  WHERE id = p_material_id;

  INSERT INTO public.inventory_transactions (
    material_id, quantity, type, notes, idempotency_key, created_by
  ) VALUES (
    p_material_id, v_adjusted_qty, 'adjustment', p_notes, p_idempotency_key, v_caller_id
  )
  RETURNING id INTO v_tx_id;

  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, new_values)
  VALUES (
    v_caller_id, 'stock_adjustment', 'materials', p_material_id,
    jsonb_build_object('quantity', p_quantity, 'direction', p_direction,
                       'remaining_stock', v_material.current_stock + v_adjusted_qty,
                       'reserved_stock', v_reserved, 'notes', p_notes)
  );

  IF v_material.current_stock + v_adjusted_qty <= v_material.min_stock THEN
    INSERT INTO public.notifications (user_id, type, title, message, reference_type, reference_id)
    SELECT DISTINCT s.user_id, 'low_stock', 'تنبيه: مخزون منخفض',
      'المادة ' || v_material.name || ' مخزونها ' || (v_material.current_stock + v_adjusted_qty),
      'materials', p_material_id
    FROM public.staff s
    WHERE s.is_active = true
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
    'remaining_stock', v_material.current_stock + v_adjusted_qty,
    'available_stock', v_material.current_stock + v_adjusted_qty - v_reserved
  );
END;
$$;

REVOKE ALL ON FUNCTION public.record_stock_adjustment(uuid, numeric, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_stock_adjustment(uuid, numeric, text, text, text) TO authenticated, service_role;

-- Example: give a role waste-only access (uncomment and set the role name).
-- INSERT INTO public.role_permissions (role_id, permission_id)
-- SELECT r.id, p.id
-- FROM public.roles r
-- JOIN public.permissions p ON p.resource = 'inventory' AND p.action = 'waste'
-- WHERE r.name = 'warehouse_worker'
-- ON CONFLICT DO NOTHING;
