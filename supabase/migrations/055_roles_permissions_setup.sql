-- ============================================================
-- 055 — Role model setup
--   super_admin : 79 permissions (includes roles:manage)
--   branch_admin: 78 permissions (super_admin minus roles:manage)
--   admin       :  5 read-only permissions
-- ============================================================

-- The old staff.role CHECK blocks 'branch_admin'. Role validity is
-- enforced by the role_id foreign key, so the literal check is removed.
ALTER TABLE public.staff DROP CONSTRAINT IF EXISTS staff_role_check;

INSERT INTO public.roles (name, description)
VALUES ('branch_admin', 'Full access restricted to own branch')
ON CONFLICT (name) DO NOTHING;

-- Guard: super_admin always keeps roles:manage.
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p
  ON p.resource = 'roles' AND p.action = 'manage'
WHERE r.name = 'super_admin'
ON CONFLICT DO NOTHING;

-- branch_admin: every super_admin permission except roles:manage.
DELETE FROM public.role_permissions
WHERE role_id = (SELECT id FROM public.roles WHERE name = 'branch_admin');

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.roles sa ON sa.name = 'super_admin'
JOIN public.role_permissions rp ON rp.role_id = sa.id
JOIN public.permissions p ON p.id = rp.permission_id
WHERE r.name = 'branch_admin'
  AND NOT (p.resource = 'roles' AND p.action = 'manage')
ON CONFLICT DO NOTHING;

-- admin: super viewer — read-only on five tabs.
DELETE FROM public.role_permissions
WHERE role_id = (SELECT id FROM public.roles WHERE name = 'admin');

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p
  ON (
    (p.resource = 'bookings'  AND p.action = 'read') OR
    (p.resource = 'customers' AND p.action = 'read') OR
    (p.resource = 'vehicles'  AND p.action = 'read') OR
    (p.resource = 'invoices'  AND p.action = 'read') OR
    (p.resource = 'inventory' AND p.action = 'read')
  )
WHERE r.name = 'admin'
ON CONFLICT DO NOTHING;
