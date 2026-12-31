-- 072: Multiple service beneficiaries for one vehicle
--
-- A vehicle has one row per branch and VIN. Different customers may receive
-- service on the same vehicle without changing its original customer or
-- duplicating the vehicle row. The original customer and all previous bookings
-- and invoices remain unchanged.

BEGIN;

-- 1) Vehicle beneficiaries -------------------------------------------------

CREATE TABLE IF NOT EXISTS public.vehicle_beneficiaries (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  vehicle_id   uuid NOT NULL REFERENCES public.vehicles(id) ON DELETE CASCADE,
  customer_id  uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  branch_id    uuid REFERENCES public.branches(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NOT NULL DEFAULT now(),
  created_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  is_active    boolean NOT NULL DEFAULT true
);

CREATE UNIQUE INDEX IF NOT EXISTS vehicle_beneficiaries_vehicle_customer_unique
  ON public.vehicle_beneficiaries (vehicle_id, customer_id);

CREATE INDEX IF NOT EXISTS vehicle_beneficiaries_customer_id_idx
  ON public.vehicle_beneficiaries (customer_id);

CREATE INDEX IF NOT EXISTS vehicle_beneficiaries_branch_id_idx
  ON public.vehicle_beneficiaries (branch_id);

ALTER TABLE public.vehicle_beneficiaries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS staff_select_vehicle_beneficiaries ON public.vehicle_beneficiaries;
CREATE POLICY staff_select_vehicle_beneficiaries
  ON public.vehicle_beneficiaries FOR SELECT
  USING (
    (
      public.has_permission(auth.uid(), 'vehicles', 'read')
      OR public.has_permission(auth.uid(), 'bookings', 'read')
    )
    AND (
      public.is_super_admin(auth.uid())
      OR branch_id IS NULL
      OR branch_id = public.get_user_branch_id(auth.uid())
    )
  );

-- Existing owners and existing booking customers become beneficiaries without
-- changing vehicle ownership, bookings, invoices, or historical records.
INSERT INTO public.vehicle_beneficiaries (vehicle_id, customer_id, branch_id)
SELECT v.id, v.customer_id, v.branch_id
FROM public.vehicles v
WHERE v.customer_id IS NOT NULL
ON CONFLICT (vehicle_id, customer_id) DO NOTHING;

INSERT INTO public.vehicle_beneficiaries (vehicle_id, customer_id, branch_id)
SELECT b.vehicle_id, b.customer_id, COALESCE(b.branch_id, v.branch_id)
FROM public.bookings b
JOIN public.vehicles v ON v.id = b.vehicle_id
WHERE b.vehicle_id IS NOT NULL
  AND b.customer_id IS NOT NULL
ON CONFLICT (vehicle_id, customer_id) DO NOTHING;

-- 2) Branch-scoped serial lookup -------------------------------------------

DROP FUNCTION IF EXISTS public.vehicles_by_serial_in_branch(text, uuid);
CREATE FUNCTION public.vehicles_by_serial_in_branch(
  p_serial text,
  p_branch_id uuid DEFAULT NULL
)
RETURNS SETOF public.vehicles
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT v.*
  FROM public.vehicles v
  WHERE lower(regexp_replace(btrim(v.vin), '[\s-]', '', 'g'))
        = lower(regexp_replace(btrim(COALESCE(p_serial, '')), '[\s-]', '', 'g'))
    AND btrim(COALESCE(p_serial, '')) <> ''
    AND (p_branch_id IS NULL OR v.branch_id = p_branch_id);
$$;

REVOKE ALL ON FUNCTION public.vehicles_by_serial_in_branch(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vehicles_by_serial_in_branch(text, uuid) TO authenticated, service_role;

-- 3) Register a customer as a beneficiary without changing vehicle ownership -

CREATE OR REPLACE FUNCTION public.ensure_vehicle_beneficiary(
  p_vehicle_id uuid,
  p_customer_id uuid,
  p_branch_id uuid DEFAULT NULL,
  p_created_by uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_vehicle record;
  v_customer record;
  v_branch uuid;
BEGIN
  SELECT id, branch_id, customer_id, is_active
  INTO v_vehicle
  FROM public.vehicles
  WHERE id = p_vehicle_id;

  IF v_vehicle IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'السيارة غير موجودة');
  END IF;

  SELECT id, branch_id, is_active
  INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id;

  IF v_customer IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'العميل غير موجود');
  END IF;

  IF v_vehicle.is_active IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'error', 'السيارة غير مفعّلة');
  END IF;

  IF v_customer.is_active IS NOT TRUE THEN
    RETURN jsonb_build_object('success', false, 'error', 'العميل غير مفعّل');
  END IF;

  IF v_vehicle.branch_id IS NOT NULL
     AND v_customer.branch_id IS NOT NULL
     AND v_vehicle.branch_id <> v_customer.branch_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'السيارة والعميل في فرعين مختلفين');
  END IF;

  v_branch := COALESCE(p_branch_id, v_vehicle.branch_id, v_customer.branch_id);

  INSERT INTO public.vehicle_beneficiaries (
    vehicle_id, customer_id, branch_id, created_by
  ) VALUES (
    p_vehicle_id, p_customer_id, v_branch, p_created_by
  )
  ON CONFLICT (vehicle_id, customer_id)
  DO UPDATE SET
    branch_id = COALESCE(vehicle_beneficiaries.branch_id, EXCLUDED.branch_id),
    last_used_at = now(),
    is_active = true;

  RETURN jsonb_build_object(
    'success', true,
    'vehicle_id', p_vehicle_id,
    'customer_id', p_customer_id,
    'branch_id', v_branch
  );
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_vehicle_beneficiary(uuid, uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_vehicle_beneficiary(uuid, uuid, uuid, uuid) TO authenticated, service_role;

-- 4) A vehicle is valid for a customer when they are its original customer,
-- an active beneficiary, or linked by the supplied booking -------------------

CREATE OR REPLACE FUNCTION public.vehicle_belongs_to_customer(
  p_vehicle_id uuid,
  p_customer_id uuid,
  p_booking_id uuid DEFAULT NULL
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.vehicles v
    WHERE v.id = p_vehicle_id
      AND v.is_active = true
      AND (
        v.customer_id = p_customer_id
        OR EXISTS (
          SELECT 1
          FROM public.vehicle_beneficiaries vb
          WHERE vb.vehicle_id = v.id
            AND vb.customer_id = p_customer_id
            AND vb.is_active = true
        )
        OR (
          p_booking_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.bookings b
            WHERE b.id = p_booking_id
              AND b.vehicle_id = v.id
              AND b.customer_id = p_customer_id
          )
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.vehicle_belongs_to_customer(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vehicle_belongs_to_customer(uuid, uuid, uuid) TO authenticated, service_role;

-- 5) create_invoice: accept beneficiaries while keeping ownership rules -----
-- Same signature and all existing invoice/material behavior is preserved.

CREATE OR REPLACE FUNCTION public.create_invoice(
  p_customer_id   uuid,
  p_vehicle_id    uuid DEFAULT NULL,
  p_booking_id    uuid DEFAULT NULL,
  p_discount      numeric DEFAULT 0,
  p_tax_rate      numeric DEFAULT 0,
  p_notes         text DEFAULT NULL,
  p_items         jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id   uuid;
  v_invoice_id  uuid;
  v_inv_number  text;
  v_subtotal    numeric := 0;
  v_tax_amount  numeric;
  v_total       numeric;
  v_item        jsonb;
  v_item_total  numeric;
  v_service_id  uuid;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  IF NOT public.has_permission(v_caller_id, 'invoices', 'create') THEN
    RETURN jsonb_build_object('success', false, 'error', 'No permission: invoices.create');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.customers WHERE id = p_customer_id AND is_active = true) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Customer not found or inactive');
  END IF;

  IF p_vehicle_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.vehicles
      WHERE id = p_vehicle_id AND is_active = true
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Vehicle not found or inactive');
    END IF;

    IF NOT public.vehicle_belongs_to_customer(p_vehicle_id, p_customer_id, p_booking_id) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Vehicle does not belong to customer or beneficiary');
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.vehicles v
      JOIN public.customers c ON c.id = p_customer_id
      WHERE v.id = p_vehicle_id
        AND v.branch_id IS NOT NULL
        AND c.branch_id IS NOT NULL
        AND v.branch_id <> c.branch_id
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Vehicle and customer belong to different branches');
    END IF;
  END IF;

  IF p_booking_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.bookings
      WHERE id = p_booking_id AND customer_id = p_customer_id
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Booking not found or does not belong to customer');
    END IF;

    IF p_vehicle_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.bookings
      WHERE id = p_booking_id
        AND customer_id = p_customer_id
        AND vehicle_id = p_vehicle_id
    ) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Booking and vehicle do not match');
    END IF;
  END IF;

  IF jsonb_array_length(p_items) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'At least one item required');
  END IF;

  IF p_discount < 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Discount cannot be negative');
  END IF;
  IF p_tax_rate < 0 OR p_tax_rate > 100 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Tax rate must be between 0 and 100');
  END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    IF (v_item->>'description') IS NULL OR trim(v_item->>'description') = '' THEN
      RETURN jsonb_build_object('success', false, 'error', 'Item description is required');
    END IF;
    IF (v_item->>'quantity') IS NULL OR (v_item->>'quantity')::numeric <= 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'Item quantity must be greater than 0');
    END IF;
    IF (v_item->>'unit_price') IS NULL OR (v_item->>'unit_price')::numeric < 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'Item unit price cannot be negative');
    END IF;
    IF COALESCE((v_item->>'discount')::numeric, 0) < 0 THEN
      RETURN jsonb_build_object('success', false, 'error', 'Item discount cannot be negative');
    END IF;
    IF COALESCE((v_item->>'tax_rate')::numeric, 0) < 0
       OR COALESCE((v_item->>'tax_rate')::numeric, 0) > 100 THEN
      RETURN jsonb_build_object('success', false, 'error', 'Item tax rate must be between 0 and 100');
    END IF;

    v_item_total := (v_item->>'quantity')::numeric * (v_item->>'unit_price')::numeric
                    - COALESCE((v_item->>'discount')::numeric, 0);
    IF v_item_total < 0 THEN v_item_total := 0; END IF;
    v_subtotal := v_subtotal + v_item_total;
  END LOOP;

  v_tax_amount := v_subtotal * (p_tax_rate / 100);
  v_total := v_subtotal + v_tax_amount - p_discount;

  IF v_total < 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Total cannot be negative');
  END IF;

  v_inv_number := public.generate_invoice_number();

  INSERT INTO public.invoices (
    invoice_number, customer_id, vehicle_id, booking_id,
    subtotal, discount, tax_rate, tax_amount, total,
    paid_amount, status, notes, created_by
  ) VALUES (
    v_inv_number, p_customer_id, p_vehicle_id, p_booking_id,
    v_subtotal, p_discount, p_tax_rate, v_tax_amount, v_total,
    0, 'draft', p_notes, v_caller_id
  ) RETURNING id INTO v_invoice_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_total := (v_item->>'quantity')::numeric * (v_item->>'unit_price')::numeric
                    - COALESCE((v_item->>'discount')::numeric, 0);
    IF v_item_total < 0 THEN v_item_total := 0; END IF;

    v_service_id := NULL;
    IF (v_item->>'service_id') IS NOT NULL AND (v_item->>'service_id') != 'null' THEN
      v_service_id := (v_item->>'service_id')::uuid;
      IF NOT EXISTS (SELECT 1 FROM public.services WHERE id = v_service_id AND is_active = true) THEN
        v_service_id := NULL;
      END IF;
    END IF;

    INSERT INTO public.invoice_items (
      invoice_id, service_id, description, quantity, unit_price, discount, tax_rate, total
    ) VALUES (
      v_invoice_id,
      v_service_id,
      trim(v_item->>'description'),
      (v_item->>'quantity')::numeric,
      (v_item->>'unit_price')::numeric,
      COALESCE((v_item->>'discount')::numeric, 0),
      COALESCE((v_item->>'tax_rate')::numeric, 0),
      v_item_total
    );
  END LOOP;

  INSERT INTO public.audit_logs (user_id, action, resource_type, resource_id, new_values)
  VALUES (v_caller_id, 'invoice_created', 'invoices', v_invoice_id,
    jsonb_build_object(
      'invoice_number', v_inv_number,
      'total', v_total,
      'customer_id', p_customer_id,
      'item_count', jsonb_array_length(p_items)
    ));

  RETURN jsonb_build_object(
    'success', true, 'invoice_id', v_invoice_id,
    'invoice_number', v_inv_number, 'total', v_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_invoice(uuid, uuid, uuid, numeric, numeric, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_invoice(uuid, uuid, uuid, numeric, numeric, text, jsonb) TO authenticated, service_role;

COMMIT;
