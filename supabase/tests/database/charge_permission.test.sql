-- Closing a comanda follows canCharge (20261208140000_charge_permission.sql).
BEGIN;
SELECT plan(6);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SELECT is((private.default_permissions('manager') ->> 'canCharge')::boolean, true, 'managers charge by default');
SELECT is((private.default_permissions('receptionist') ->> 'canCharge')::boolean, false, 'reception does not charge by default');
SELECT is((private.default_permissions('member_operator') ->> 'canCharge')::boolean, false, 'professionals do not charge by default');

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-k', 'o@k', 'Owner', true, false, now(), now()),
  ('desk-k', 'd@k', 'Desk', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-k', 'org-k', 'Org K', 'org-k', 'barbershop', 'owner-k', '{}', now(), now());
INSERT INTO public.org_roles (org_id, id, name, permissions) VALUES
  ('org-k', 'desk-no-charge', 'Recepção sem caixa', '{"canManageCustomers": true, "canCharge": false}');
INSERT INTO public.memberships (org_id, id, user_id, access_kind, role_id, status, joined_at, permissions, updated_at) VALUES
  ('org-k', 'org-k_owner-k', 'owner-k', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now()),
  ('org-k', 'org-k_desk-k', 'desk-k', 'receptionist', 'desk-no-charge', 'active', now(), '{}', now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-k', 'unit-k', 'Unit K', 'unit-k', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', false, now(), now());
INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
  ('org-k', 'ord-k', 'unit-k', NULL, 'open', 0, 0, 0, '[]', now(), now());

SELECT is((SELECT (permissions ->> 'canCharge')::boolean FROM public.memberships WHERE id = 'org-k_desk-k'), false,
  'the membership mirrors the role without caixa');

SET LOCAL ROLE authenticated;

SELECT pg_temp.as_user('desk-k');
SELECT throws_ok($$ SELECT public.close_order('org-k', 'ord-k', false) $$, '42501', 'charge_not_allowed',
  'a role without caixa cannot close a comanda');

SELECT pg_temp.as_user('owner-k');
SELECT throws_ok($$ SELECT public.close_order('org-k', 'ord-k', false) $$, 'P0001', 'order_without_items',
  'the owner passes the caixa gate and stops further on, at the empty comanda');

SELECT * FROM finish();
ROLLBACK;
