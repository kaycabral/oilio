-- Undoing a closed sale follows canVoidSales or canViewFinancials (20270101960000_void_sales_permission.sql).
BEGIN;
SELECT plan(9);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SELECT ok('canVoidSales' = ANY (private.permission_keys()), 'canVoidSales is a role permission');
SELECT is((private.default_permissions('receptionist') ->> 'canVoidSales')::boolean, false,
  'reception does not void sales by default');
SELECT is((private.normalize_permissions('{}') ->> 'canVoidSales')::boolean, false,
  'a role saved without the flag does not void sales');

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-v', 'o@v', 'Owner', true, false, now(), now()),
  ('void-v', 'v@v', 'Void', true, false, now(), now()),
  ('fin-v', 'f@v', 'Fin', true, false, now(), now()),
  ('none-v', 'n@v', 'None', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-v', 'org-v', 'Org V', 'org-v', 'barbershop', 'owner-v', '{}', now(), now());
INSERT INTO public.org_roles (org_id, id, name, permissions) VALUES
  ('org-v', 'desk-void', 'Recepção que desfaz', '{"canManageCustomers": true, "canVoidSales": true}'),
  ('org-v', 'desk-fin', 'Recepção financeira', '{"canManageCustomers": true, "canViewFinancials": true}'),
  ('org-v', 'desk-none', 'Recepção sem desfazer', '{"canManageCustomers": true}');
INSERT INTO public.memberships (org_id, id, user_id, access_kind, role_id, status, joined_at, permissions, updated_at) VALUES
  ('org-v', 'org-v_owner-v', 'owner-v', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now()),
  ('org-v', 'org-v_void-v', 'void-v', 'receptionist', 'desk-void', 'active', now(), '{}', now()),
  ('org-v', 'org-v_fin-v', 'fin-v', 'receptionist', 'desk-fin', 'active', now(), '{}', now()),
  ('org-v', 'org-v_none-v', 'none-v', 'receptionist', 'desk-none', 'active', now(), '{}', now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-v', 'unit-v', 'Unit V', 'unit-v', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());
INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, closed_at, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org-v', 'ord-v', 'unit-v', NULL, 'closed', now() - interval '1 day', 0, 0, 0, '[]', now(), now());

SET LOCAL ROLE authenticated;

SELECT pg_temp.as_user('void-v');
SELECT is(private.can(('org-v'), 'canViewFinancials'), false, 'the void-only role does not see the finances');
SELECT lives_ok($$ SELECT public.undo_close_order('org-v', 'ord-v') $$,
  'a role with only canVoidSales undoes a closed sale');
SELECT is((SELECT status FROM public.orders WHERE id = 'ord-v'), 'open', 'the sale is open again');

SELECT pg_temp.as_user('none-v');
SELECT throws_ok($$ SELECT public.undo_close_order('org-v', 'ord-v') $$, '42501', 'not_a_manager',
  'a role with neither permission is refused');

SELECT pg_temp.as_user('fin-v');
SELECT throws_ok($$ SELECT public.undo_close_order('org-v', 'missing') $$, 'P0002', 'order_not_found',
  'canViewFinancials still passes the gate');

SELECT pg_temp.as_user('owner-v');
SELECT throws_ok($$ SELECT public.undo_close_order('org-v', 'missing') $$, 'P0002', 'order_not_found',
  'the owner passes the gate');

SELECT * FROM finish();
ROLLBACK;
