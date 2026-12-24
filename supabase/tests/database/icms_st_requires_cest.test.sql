-- ICMS-ST needs its CEST (20270105130000_icms_st_requires_cest.sql): the
-- catalog CHECK, the unit defaults and the "fix one, fix all" classification.
BEGIN;
SELECT plan(14);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-cest', 'o@cest', 'Owner', true, false, now(), now()),
  ('desk-cest', 'd@cest', 'Desk', true, false, now(), now()),
  ('owner-other', 'o@other', 'Other', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-cest', 'org-cest', 'Org CEST', 'org-cest', 'barbershop', 'owner-cest', '{}', now(), now()),
  ('org-other', 'org-other', 'Org Other', 'org-other', 'barbershop', 'owner-other', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, role, role_id, status, joined_at, permissions, updated_at) VALUES
  ('org-cest', 'org-cest_owner-cest', 'owner-cest', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now()),
  ('org-cest', 'org-cest_desk-cest', 'desk-cest', 'receptionist', NULL, 'active', now(), private.default_permissions('receptionist'), now()),
  ('org-other', 'org-other_owner-other', 'owner-other', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, mobile, created_at, updated_at) VALUES
  ('org-cest', 'unit-cest', 'C', 'c', 'America/Manaus', 'appointment', 'informal', '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30}', '{"kind":"informal"}', true, '5592987654321', now(), now()),
  ('org-other', 'unit-other', 'O', 'o', 'America/Manaus', 'appointment', 'informal', '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30}', '{"kind":"informal"}', true, '5592987654321', now(), now());

SELECT throws_ok($$ INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, cest, fiscal, created_at, updated_at)
  VALUES ('org-cest', 'unit-cest', 'x1', 'product', 'X', 100, 'visible', true, false, '25232910', NULL, '{"icms":{"code":"500"}}', now(), now()) $$,
  '23514', NULL, 'CSOSN 500 without CEST is refused');
SELECT throws_ok($$ INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, cest, fiscal, created_at, updated_at)
  VALUES ('org-cest', 'unit-cest', 'x2', 'product', 'X', 100, 'visible', true, false, '25232910', NULL, '{"icms":{"code":"60"}}', now(), now()) $$,
  '23514', NULL, 'CST 60 without CEST is refused');
SELECT throws_ok($$ INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, cest, fiscal, created_at, updated_at)
  VALUES ('org-cest', 'unit-cest', 'x3', 'product', 'X', 100, 'visible', true, false, '25232910', NULL, '{"icms":{"code":"201"}}', now(), now()) $$,
  '23514', NULL, 'CSOSN 201 without CEST is refused');

INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, cest, fiscal, created_at, updated_at) VALUES
  ('org-cest', 'unit-cest', 'a', 'product', 'Cimento A', 100, 'visible', true, false, '25232910', NULL, '{"cfop":"5102","icms":{"code":"102"},"origin":"0"}', now(), now()),
  ('org-cest', 'unit-cest', 'b', 'product', 'Cimento B', 100, 'visible', true, false, '25232910', NULL, '{"cfop":"5102","icms":{"code":"102"},"origin":"1"}', now(), now()),
  ('org-cest', 'unit-cest', 'd', 'product', 'Cimento D', 100, 'visible', true, false, '25232910', '0500100', '{"cfop":"5405","icms":{"code":"500"}}', now(), now()),
  ('org-other', 'unit-other', 'e', 'product', 'Cimento E', 100, 'visible', true, false, '25232910', NULL, '{"cfop":"5102","icms":{"code":"102"}}', now(), now());
SELECT pass('ST with CEST and non-ST without CEST are stored') FROM public.catalog_items WHERE id = 'd';

SELECT throws_ok($$ UPDATE public.catalog_items SET cest = NULL WHERE id = 'd' $$,
  '23514', NULL, 'clearing the CEST of an ST item is refused');

SELECT throws_ok($$ INSERT INTO public.unit_nfce_settings (org_id, unit_id, default_csosn) VALUES ('org-cest', 'unit-cest', '500') $$,
  '23514', NULL, 'a unit default CSOSN cannot be ST');
SELECT throws_ok($$ INSERT INTO public.unit_nfce_settings (org_id, unit_id, default_icms_cst) VALUES ('org-cest', 'unit-cest', '60') $$,
  '23514', NULL, 'a unit default CST cannot be ST');

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('owner-cest');
SELECT throws_ok($$ SELECT public.apply_catalog_icms('org-cest', '[{"id":"a","cfop":"5405","csosn":"202","cest":null}]') $$,
  '22023', NULL, 'apply_catalog_icms refuses any ST code without CEST');
SELECT throws_ok($$ SELECT public.apply_catalog_classification('org-cest',
  '{"ncm":"25232910","cfop":"5102","icmsCode":"102","cest":null}', '{"ncm":"25232910","cfop":"5405","icmsCode":"500","cest":null}') $$,
  '22023', NULL, 'fix-all refuses ST without CEST');
SELECT is(public.apply_catalog_classification('org-cest',
  '{"ncm":"25232910","cfop":"5102","icmsCode":"102","cest":null}',
  '{"ncm":"25232910","cfop":"5405","icmsCode":"500","cest":"0500100"}', 'a'), 1,
  'fix-all changes the other products with the same NCM and previous codes');

SELECT pg_temp.as_user('desk-cest');
SELECT throws_ok($$ SELECT public.apply_catalog_classification('org-cest',
  '{"ncm":"25232910","cfop":"5102","icmsCode":"102","cest":null}', '{"ncm":"25232910","cfop":"5405","icmsCode":"500","cest":"0500100"}') $$,
  '42501', NULL, 'a member without catalog permission cannot apply');
RESET ROLE;

SELECT is((SELECT fiscal FROM public.catalog_items WHERE id = 'b'),
  '{"cfop":"5405","icms":{"code":"500"},"origin":"1"}'::jsonb, 'keeps the origin of each product');
SELECT is((SELECT array_agg(id ORDER BY id) FROM public.catalog_items WHERE cest IS NULL AND org_id IN ('org-cest', 'org-other') AND kind = 'product'),
  ARRAY['a', 'e'], 'leaves the edited product and other orgs alone');
SELECT is((SELECT count(*)::int FROM public.catalog_items WHERE private.is_icms_st_code(fiscal #>> '{icms,code}') AND cest IS NULL),
  0, 'no ST item without CEST anywhere');

SELECT * FROM finish();
ROLLBACK;
