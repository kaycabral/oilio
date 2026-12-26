-- Per-unit Google review link (20270126100000_unit_google_review_url.sql).
BEGIN;
SELECT plan(8);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-r', 'o@r', 'Owner', true, false, now(), now()),
  ('fin-r', 'f@r', 'Fin', true, false, now(), now()),
  ('owner-x', 'o@x', 'Other', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-r', 'org-r', 'Org R', 'org-r', 'barbershop', 'owner-r', '{}', now(), now()),
  ('org-x', 'org-x', 'Org X', 'org-x', 'barbershop', 'owner-x', '{}', now(), now());
INSERT INTO public.org_roles (org_id, id, name, permissions) VALUES
  ('org-r', 'only-fin', 'Só financeiro', '{"canViewFinancials": true}');
INSERT INTO public.memberships (org_id, id, user_id, access_kind, role_id, status, joined_at, permissions, updated_at) VALUES
  ('org-r', 'org-r_owner-r', 'owner-r', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now()),
  ('org-r', 'org-r_fin-r', 'fin-r', 'receptionist', 'only-fin', 'active', now(), '{}', now()),
  ('org-x', 'org-x_owner-x', 'owner-x', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at) VALUES
  ('org-r', 'unit-r', 'Unit R', 'unit-r', 'America/Sao_Paulo', 'appointment', 'informal', '{}', '{}', '{}', true, now(), now());

SELECT throws_ok(
  $$ UPDATE public.units SET google_review_url = 'http://g.page/r/abc/review' WHERE id = 'unit-r' $$,
  '23514', NULL, 'plain http is refused');
SELECT throws_ok(
  $$ UPDATE public.units SET google_review_url = 'https://evil.example/google.com/review' WHERE id = 'unit-r' $$,
  '23514', NULL, 'a host other than Google is refused');

SET LOCAL ROLE authenticated;

SELECT pg_temp.as_user('owner-r');
SELECT lives_ok(
  $$ UPDATE public.units SET google_review_url = 'https://g.page/r/CabcDEF/review' WHERE id = 'unit-r' $$,
  'the manager saves a Google review link');
SELECT is((SELECT google_review_url FROM public.units WHERE id = 'unit-r'),
  'https://g.page/r/CabcDEF/review', 'the link is stored on the unit');

SELECT pg_temp.as_user('fin-r');
UPDATE public.units SET google_review_url = 'https://maps.app.goo.gl/hacked' WHERE id = 'unit-r';
SELECT pg_temp.as_user('owner-r');
SELECT is((SELECT google_review_url FROM public.units WHERE id = 'unit-r'),
  'https://g.page/r/CabcDEF/review', 'a member without team management cannot change it');

SELECT pg_temp.as_user('owner-x');
SELECT is((SELECT count(*)::int FROM public.units WHERE id = 'unit-r'), 0,
  'another org does not see the unit or its link');

RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT google_review_url FROM public.units $$, '42501', NULL,
  'the anonymous API cannot read the link');

RESET ROLE;
SET LOCAL ROLE service_role;
SELECT lives_ok($$ SELECT google_review_url FROM public.units WHERE id = 'unit-r' $$,
  'service_role reads the link');

SELECT * FROM finish();
ROLLBACK;
