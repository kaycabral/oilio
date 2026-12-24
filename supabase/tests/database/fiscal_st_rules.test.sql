-- ICMS-ST lists (20270104110000_fiscal_st_rules.sql): public read-only
-- reference data, and the catalog managers' bulk apply of the suggestions.
BEGIN;
SELECT plan(12);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SELECT cmp_ok((SELECT count(*)::int FROM public.fiscal_st_rules WHERE uf = 'AM'), '>=', 870,
  'the Amazonas list is seeded');
SELECT is((SELECT ncm_prefixes FROM public.fiscal_st_rules WHERE uf = 'AM' AND cest = '0500100'),
  ARRAY['2523'], 'cement is listed by its heading');
SELECT throws_ok($$ INSERT INTO public.fiscal_st_rules (uf, segment, cest, ncm_prefixes, description, valid_from, source_url, reviewed_on)
  VALUES ('AM', '10', '0500200', ARRAY['2523'], 'x', '2023-01-01', 'u', '2026-12-24') $$,
  '23514', NULL, 'the CEST belongs to its segment');

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-st', 'o@st', 'Owner', true, false, now(), now()),
  ('desk-st', 'd@st', 'Desk', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-st', 'org-st', 'Org ST', 'org-st', 'barbershop', 'owner-st', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, role, role_id, status, joined_at, permissions, updated_at) VALUES
  ('org-st', 'org-st_owner-st', 'owner-st', 'owner', NULL, 'active', now(), private.default_permissions('owner'), now()),
  ('org-st', 'org-st_desk-st', 'desk-st', 'receptionist', NULL, 'active', now(), private.default_permissions('receptionist'), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, mobile, created_at, updated_at) VALUES
  ('org-st', 'unit-st', 'ST', 'st', 'America/Manaus', 'appointment', 'informal',
   '{"postalCode":"69005000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":null,"complement":null}',
   '{"mode":"appointment","slotMinutes":30}', '{"kind":"informal"}', true, '5592987654321', now(), now());
INSERT INTO public.catalog_items (org_id, unit_id, id, kind, name, price_cents, price_visibility, active, public_visible, ncm, cest, fiscal, created_at, updated_at) VALUES
  ('org-st', 'unit-st', 'cim', 'product', 'Cimento', 3990, 'visible', true, false, '25232910', NULL, '{"cfop":"5102","icms":{"code":"102"},"origin":"1"}', now(), now()),
  ('org-st', 'unit-st', 'enx', 'product', 'Enxada', 4990, 'visible', true, false, '82013000', '0800400', NULL, now(), now());

SET LOCAL ROLE anon;
SELECT cmp_ok((SELECT count(*)::int FROM public.fiscal_st_rules), '>', 0, 'anyone reads the lists');
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('owner-st');
SELECT throws_ok($$ DELETE FROM public.fiscal_st_rules $$, '42501', NULL, 'signed-in users cannot write the lists');

SELECT throws_ok($$ SELECT public.apply_catalog_icms('org-st', '[{"id":"cim","cfop":"5405","csosn":"500","cest":null}]') $$,
  '22023', NULL, 'CSOSN 500 needs a CEST');
SELECT throws_ok($$ SELECT public.apply_catalog_icms('org-st', '{}') $$, '22023', NULL, 'changes are a list');
SELECT is(public.apply_catalog_icms('org-st', $j$[
  {"id":"cim","cfop":"5405","csosn":"500","cest":"0500100","expectedFiscal":{"cfop":"5102","icms":{"code":"102"},"origin":"1"},"expectedCest":null},
  {"id":"enx","cfop":"5102","csosn":"102","cest":"0800400","expectedFiscal":null,"expectedCest":"0800400"},
  {"id":"cim","cfop":"5102","csosn":"102","cest":null,"expectedFiscal":null,"expectedCest":null}
]$j$), 2, 'applies the changes whose current values still match');

SELECT pg_temp.as_user('desk-st');
SELECT throws_ok($$ SELECT public.apply_catalog_icms('org-st', '[]') $$, '42501', NULL,
  'a member without catalog permission cannot apply');
RESET ROLE;

SELECT is((SELECT fiscal FROM public.catalog_items WHERE id = 'cim'),
  '{"cfop":"5405","icms":{"code":"500"},"origin":"1"}'::jsonb, 'keeps the origin and sets CFOP and CSOSN');
SELECT is((SELECT cest FROM public.catalog_items WHERE id = 'cim'), '0500100', 'stores the CEST of the entry');
SELECT is((SELECT fiscal FROM public.catalog_items WHERE id = 'enx'),
  '{"cfop":"5102","icms":{"code":"102"},"origin":"0"}'::jsonb, 'a product without taxation gets origin 0');

SELECT * FROM finish();
ROLLBACK;
