
DROP POLICY IF EXISTS "staff_select_all_commission_rules" ON public.commission_rules;
CREATE POLICY "staff_select_all_commission_rules"
  ON public.commission_rules FOR SELECT
  USING (
    public.has_permission(auth.uid(), 'commission_rules', 'read')
    AND (
      branch_id IS NULL
      OR public.is_super_admin(auth.uid())
      OR branch_id = public.get_user_branch_id(auth.uid())
      OR branch_id = (
        SELECT d.branch_id FROM public.dealers d
        WHERE d.user_id = auth.uid() AND d.is_active = true
      )
    )
  );

DROP POLICY IF EXISTS "dealer_select_active_rules" ON public.commission_rules;
CREATE POLICY "dealer_select_active_rules"
  ON public.commission_rules FOR SELECT
  TO authenticated
  USING (
    is_active = true
    AND (dealer_id IS NULL OR dealer_id = public.get_dealer_id(auth.uid()))
    AND (
      branch_id IS NULL
      OR public.is_super_admin(auth.uid())
      OR branch_id = public.get_user_branch_id(auth.uid())
      OR branch_id = (
        SELECT d.branch_id FROM public.dealers d
        WHERE d.user_id = auth.uid() AND d.is_active = true
      )
    )
  );
