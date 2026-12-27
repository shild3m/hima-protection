
DROP FUNCTION IF EXISTS public.dashboard_revenue_month(timestamptz);
CREATE OR REPLACE FUNCTION public.dashboard_revenue_month(
  p_month_start timestamptz,
  p_branch_id uuid DEFAULT NULL
)
RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(paid_amount), 0)
  FROM invoices
  WHERE status IN ('paid', 'partially_paid')
    AND updated_at >= p_month_start
    AND (p_branch_id IS NULL OR branch_id = p_branch_id);
$$;

-- 1.2 Pending payments (issued, not fully paid).
DROP FUNCTION IF EXISTS public.dashboard_pending_payments();
CREATE OR REPLACE FUNCTION public.dashboard_pending_payments(
  p_branch_id uuid DEFAULT NULL
)
RETURNS TABLE(pending_total numeric, pending_count bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(total - COALESCE(paid_amount, 0)), 0), COUNT(*)
  FROM invoices
  WHERE status IN ('issued', 'partially_paid')
    AND (p_branch_id IS NULL OR branch_id = p_branch_id);
$$;

-- 1.3 Pending commissions.
DROP FUNCTION IF EXISTS public.dashboard_pending_commissions();
CREATE OR REPLACE FUNCTION public.dashboard_pending_commissions(
  p_branch_id uuid DEFAULT NULL
)
RETURNS numeric
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(SUM(calculated_amount), 0)
  FROM commissions
  WHERE status = 'pending'
    AND (p_branch_id IS NULL OR branch_id = p_branch_id);
$$;

-- 1.4 Bookings by status for one day.
DROP FUNCTION IF EXISTS public.dashboard_bookings_by_status(date);
CREATE OR REPLACE FUNCTION public.dashboard_bookings_by_status(
  p_date date,
  p_branch_id uuid DEFAULT NULL
)
RETURNS TABLE(status text, count bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.status, COUNT(*)
  FROM bookings b
  WHERE b.created_at >= p_date
    AND b.created_at < p_date + interval '1 day'
    AND (p_branch_id IS NULL OR b.branch_id = p_branch_id)
  GROUP BY b.status;
$$;

-- 1.5 Revenue chart grouped by day.
DROP FUNCTION IF EXISTS public.dashboard_revenue_chart(date, date);
CREATE OR REPLACE FUNCTION public.dashboard_revenue_chart(
  p_from date,
  p_to date,
  p_branch_id uuid DEFAULT NULL
)
RETURNS TABLE(day date, total numeric)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (updated_at AT TIME ZONE 'UTC')::date AS day,
    COALESCE(SUM(paid_amount), 0) AS total
  FROM invoices
  WHERE status IN ('paid', 'partially_paid')
    AND updated_at >= p_from
    AND updated_at < p_to + interval '1 day'
    AND (p_branch_id IS NULL OR branch_id = p_branch_id)
  GROUP BY (updated_at AT TIME ZONE 'UTC')::date
  ORDER BY day;
$$;

-- 1.6 Bookings chart grouped by status.
DROP FUNCTION IF EXISTS public.dashboard_bookings_chart(date, date);
CREATE OR REPLACE FUNCTION public.dashboard_bookings_chart(
  p_from date,
  p_to date,
  p_branch_id uuid DEFAULT NULL
)
RETURNS TABLE(status text, count bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT b.status, COUNT(*)
  FROM bookings b
  WHERE b.created_at >= p_from
    AND b.created_at < p_to + interval '1 day'
    AND (p_branch_id IS NULL OR b.branch_id = p_branch_id)
  GROUP BY b.status
  ORDER BY COUNT(*) DESC;
$$;

-- 1.7 Completed bookings by service name.
DROP FUNCTION IF EXISTS public.dashboard_services_chart(date, date);
CREATE OR REPLACE FUNCTION public.dashboard_services_chart(
  p_from date,
  p_to date,
  p_branch_id uuid DEFAULT NULL
)
RETURNS TABLE(service_name text, count bigint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(s.name, 'غير معروف'), COUNT(*)
  FROM bookings b
  LEFT JOIN services s ON s.id = b.service_id
  WHERE b.created_at >= p_from
    AND b.created_at < p_to + interval '1 day'
    AND b.status = 'completed'
    AND (p_branch_id IS NULL OR b.branch_id = p_branch_id)
  GROUP BY s.name
  ORDER BY COUNT(*) DESC;
$$;

-- 1.8 Dealer performance (dealers of one branch, or all).
DROP FUNCTION IF EXISTS public.dashboard_dealer_performance();
CREATE OR REPLACE FUNCTION public.dashboard_dealer_performance(
  p_branch_id uuid DEFAULT NULL
)
RETURNS TABLE(dealer_name text, referral_count bigint, commission_sum numeric)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    d.business_name,
    COALESCE(r.cnt, 0),
    COALESCE(c.total, 0)
  FROM dealers d
  LEFT JOIN (
    SELECT dealer_id, COUNT(*) AS cnt
    FROM referrals
    WHERE p_branch_id IS NULL OR branch_id = p_branch_id
    GROUP BY dealer_id
  ) r ON r.dealer_id = d.id
  LEFT JOIN (
    SELECT dealer_id, SUM(COALESCE(calculated_amount, 0)) AS total
    FROM commissions
    WHERE p_branch_id IS NULL OR branch_id = p_branch_id
    GROUP BY dealer_id
  ) c ON c.dealer_id = d.id
  WHERE d.is_active = true
    AND (p_branch_id IS NULL OR d.branch_id = p_branch_id)
  ORDER BY COALESCE(r.cnt, 0) DESC
  LIMIT 10;
$$;

-- 1.9 Materials at or below their minimum for one branch (or all).
DROP FUNCTION IF EXISTS public.dashboard_low_stock_count();
CREATE OR REPLACE FUNCTION public.dashboard_low_stock_count(
  p_branch_id uuid DEFAULT NULL
)
RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COUNT(*)
  FROM materials m
  LEFT JOIN (
    SELECT material_id, SUM(current_stock) AS total_stock
    FROM material_stocks
    WHERE p_branch_id IS NULL OR branch_id = p_branch_id
    GROUP BY material_id
  ) ms ON ms.material_id = m.id
  WHERE m.is_active = true
    AND (COALESCE(ms.total_stock, 0) <= 0 OR COALESCE(ms.total_stock, 0) <= m.min_stock);
$$;

-- ------------------------------------------------------------
-- 2) Notifications: only the staff of the target branch
-- ------------------------------------------------------------
DROP FUNCTION IF EXISTS public.create_notifications_for_role(text, text, text, text, text, text, uuid);
CREATE OR REPLACE FUNCTION public.create_notifications_for_role(
  p_resource    text,
  p_action      text,
  p_type        text,
  p_title       text,
  p_message     text DEFAULT NULL,
  p_reference_type text DEFAULT NULL,
  p_reference_id   uuid DEFAULT NULL,
  p_branch_id      uuid DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id uuid;
  v_count integer := 0;
  v_row   record;
  v_has_manage boolean;
BEGIN
  -- Auth check: caller must be authenticated
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  -- Authorization check: caller must have notifications:manage
  SELECT EXISTS (
    SELECT 1
    FROM public.staff s
    JOIN public.role_permissions rp ON rp.role_id = s.role_id
    JOIN public.permissions p ON rp.permission_id = p.id
    WHERE s.user_id = v_caller_id
      AND s.is_active = true
      AND p.resource = 'notifications'
      AND p.action = 'manage'
  ) INTO v_has_manage;

  IF NOT v_has_manage THEN
    RAISE EXCEPTION 'Insufficient permissions';
  END IF;

  -- A branch caller may only notify his own branch (super admins stay global).
  IF p_branch_id IS NOT NULL
     AND NOT public.can_access_branch(v_caller_id, p_branch_id) THEN
    RAISE EXCEPTION 'Branch not allowed';
  END IF;

  FOR v_row IN
    SELECT DISTINCT s.user_id
    FROM public.staff s
    WHERE s.is_active = true
      AND s.user_id IS NOT NULL
      AND (
        p_branch_id IS NULL
        OR s.branch_id = p_branch_id
        OR public.is_super_admin(s.user_id)
      )
      AND EXISTS (
        SELECT 1
        FROM public.role_permissions rp
        JOIN public.permissions p ON rp.permission_id = p.id
        WHERE rp.role_id = s.role_id
          AND p.resource = p_resource
          AND p.action = p_action
      )
  LOOP
    PERFORM public.create_notification(
      v_row.user_id, p_type, p_title, p_message,
      p_reference_type, p_reference_id
    );
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- ------------------------------------------------------------
-- 3) Execution  ights
-- ------------------------------------------------------------
REVOKE ALL ON FUNCTION public.dashboard_revenue_month(timestamptz, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_revenue_month(timestamptz, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.dashboard_pending_payments(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_pending_payments(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.dashboard_pending_commissions(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_pending_commissions(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.dashboard_bookings_by_status(date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_bookings_by_status(date, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.dashboard_revenue_chart(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_revenue_chart(date, date, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.dashboard_bookings_chart(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_bookings_chart(date, date, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.dashboard_services_chart(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_services_chart(date, date, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.dashboard_dealer_performance(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_dealer_performance(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.dashboard_low_stock_count(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dashboard_low_stock_count(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.create_notifications_for_role(text, text, text, text, text, text, uuid, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.create_notifications_for_role(text, text, text, text, text, text, uuid, uuid) TO authenticated;
