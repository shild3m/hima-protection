

DROP POLICY IF EXISTS "staff_delete_expenses" ON public.expenses;
CREATE POLICY "staff_delete_expenses"
  ON public.expenses FOR DELETE
  USING (public.has_permission(auth.uid(), 'expenses', 'delete'));

-- 2) materials — inventory_manager/admin with materials:delete
DROP POLICY IF EXISTS "staff_delete_materials" ON public.materials;
CREATE POLICY "staff_delete_materials"
  ON public.materials FOR DELETE
  USING (public.has_permission(auth.uid(), 'materials', 'delete'));


