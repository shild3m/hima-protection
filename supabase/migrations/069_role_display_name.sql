-- ============================================================
-- 069: Role display name (الاسم الظاهر في النظام)
--   * roles.name stays the technical English identifier that every
--     permission check in the code compares against
--   * roles.display_name is the Arabic name shown in the UI
--   * Backfills the three built-in roles
-- ============================================================

ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS display_name text;

UPDATE public.roles SET display_name = 'مدير النظام'
  WHERE name = 'super_admin' AND (display_name IS NULL OR btrim(display_name) = '');

UPDATE public.roles SET display_name = 'مدير الفرع'
  WHERE name = 'branch_admin' AND (display_name IS NULL OR btrim(display_name) = '');

UPDATE public.roles SET display_name = 'مدير'
  WHERE name = 'admin' AND (display_name IS NULL OR btrim(display_name) = '');

-- Any other role left empty falls back to its technical name, so the
-- NOT NULL constraint below can hold without losing rows.
UPDATE public.roles SET display_name = name
  WHERE display_name IS NULL OR btrim(display_name) = '';

ALTER TABLE public.roles ALTER COLUMN display_name SET NOT NULL;

ALTER TABLE public.roles DROP CONSTRAINT IF EXISTS roles_display_name_not_blank;
ALTER TABLE public.roles ADD CONSTRAINT roles_display_name_not_blank
  CHECK (btrim(display_name) <> '');

CREATE UNIQUE INDEX IF NOT EXISTS roles_display_name_unique
  ON public.roles (lower(btrim(display_name)));
