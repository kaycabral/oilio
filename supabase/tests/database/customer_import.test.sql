-- Customer import (20261215100000_customer_import.sql): only the owner previews
-- and applies; applying creates new customers, fills only the blanks of an
-- existing one, never touches a customer with their own account, and importing
-- the same source again completes instead of duplicating.
BEGIN;
SELECT plan(23);

INSERT INTO public.users (uid, email, display_name, email_verified, mobile, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, NULL, true, now(), now(), now()),
  ('manager', 'm@t', 'Manager', true, NULL, true, now(), now(), now()),
  ('walkin', NULL, 'Walk In', false, '5583911110000', false, NULL, now(), now()),
  ('claimed', 'claimed@t', 'Has Account', true, '5583922220000', true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org', 'org_manager', 'manager', 'manager', 'active', now(), private.default_permissions('manager'), now());
INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org', 'c_walkin', 'walkin', now(), now()),
  ('org', 'c_claimed', 'claimed', now(), now());

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SET LOCAL ROLE authenticated;

SELECT pg_temp.act_as('manager');
SELECT throws_ok($$INSERT INTO public.data_imports (org_id, id, source, entity, status, plan, summary, created_by)
  VALUES ('org', 'imp_m', 'cashbarber', 'customers', 'preview', '[]', '{}', 'manager')$$,
  '42501', NULL, 'a manager cannot write an import');

SELECT pg_temp.act_as('owner');
SELECT throws_ok($$INSERT INTO public.data_imports (org_id, id, source, entity, status, plan, summary, created_by)
  VALUES ('org', 'imp_o', 'cashbarber', 'customers', 'preview', '[]', '{}', 'owner')$$,
  '42501', NULL, 'only the import worker writes an import, not even the owner');

RESET ROLE;
INSERT INTO public.data_imports (org_id, id, source, entity, status, plan, summary, created_by)
  VALUES ('org', 'imp1', 'cashbarber', 'customers', 'preview', '[
    {"op":"create","externalId":"1","name":"Novo Cliente","mobile":"5583933330000","email":"novo@t","birthDate":"1990-05-01","taxId":"12345678909","address":{"postalCode":"58000000","state":"PB","city":"João Pessoa","neighborhood":"Centro","street":"Rua A","number":"10","complement":null}},
    {"op":"fill","externalId":"2","customerId":"c_walkin","name":"Outro Nome","mobile":"5583911110000","email":"walkin@t","birthDate":"1985-01-01","taxId":"98765432100","address":null},
    {"op":"link","externalId":"3","customerId":"c_claimed","name":"Imported Name","mobile":"5583922220000","email":"x@t","birthDate":"2000-01-01","taxId":"11122233344","address":null}
  ]', '{}', 'owner');
SET LOCAL ROLE authenticated;

SELECT pg_temp.act_as('manager');
SELECT throws_ok($$SELECT public.apply_customer_import('org', 'imp1')$$, '42501', NULL, 'a manager cannot apply an import');
SELECT is((SELECT count(*)::int FROM public.data_imports), 0, 'a manager does not see imports');

SELECT pg_temp.act_as('owner');
SELECT is(public.apply_customer_import('org', 'imp1'),
  '{"created":1,"filled":1,"linked":1,"skipped":0,"overQuota":0}'::jsonb, 'applying reports what was done');

RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.customers WHERE org_id = 'org'), 3, 'one new customer is created');
SELECT is((SELECT u.tax_identity->>'taxId' FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  JOIN public.import_links l ON l.local_id = c.id WHERE l.external_id = '1'), '12345678909', 'the new customer keeps the CPF');
SELECT is((SELECT u.address->>'city' FROM public.import_links l JOIN public.customers c ON c.id = l.local_id
  JOIN public.users u ON u.uid = c.user_id WHERE l.external_id = '1'), 'João Pessoa', 'the new customer keeps the address');
SELECT is((SELECT display_name FROM public.users WHERE uid = 'walkin'), 'Walk In', 'filling never overwrites the name');
SELECT is((SELECT email FROM public.users WHERE uid = 'walkin'), 'walkin@t', 'filling completes an empty e-mail');
SELECT is((SELECT tax_identity->>'taxId' FROM public.users WHERE uid = 'walkin'), '98765432100', 'filling completes an empty CPF');
SELECT is((SELECT row(display_name, email, birth_date, tax_identity)::text FROM public.users WHERE uid = 'claimed'),
  row('Has Account', 'claimed@t', NULL::date, NULL::jsonb)::text, 'a customer with their own account is never touched');
SELECT is((SELECT status || ':' || (plan IS NULL)::text FROM public.data_imports WHERE id = 'imp1'), 'applied:true',
  'an applied import keeps no personal data');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.apply_customer_import('org', 'imp1')$$, '55000', NULL, 'an import is applied once');

RESET ROLE;
INSERT INTO public.data_imports (org_id, id, source, entity, status, plan, summary, created_by)
VALUES ('org', 'imp2', 'cashbarber', 'customers', 'preview', '[
  {"op":"create","externalId":"1","name":"Novo Cliente","mobile":"5583933330000","email":"novo@t","birthDate":null,"taxId":null,"address":null}
]', '{}', 'owner');
SET LOCAL ROLE authenticated;
SELECT is(public.apply_customer_import('org', 'imp2'),
  '{"created":0,"filled":1,"linked":0,"skipped":0,"overQuota":0}'::jsonb, 'importing the same customer again completes instead of duplicating');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.customers WHERE org_id = 'org'), 3, 'no duplicate on reimport');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
RESET ROLE;
INSERT INTO public.data_imports (org_id, id, source, entity, status, plan, summary, created_by)
VALUES ('org', 'imp3', 'cashbarber', 'customers', 'preview', '[]', '{}', 'owner');
SET LOCAL ROLE authenticated;
SELECT public.discard_data_import('org', 'imp3');
SELECT is((SELECT status FROM public.data_imports WHERE id = 'imp3'), 'discarded', 'the owner discards a preview');

SELECT pg_temp.act_as('manager');
SELECT public.update_customer_profile('org', 'c_walkin', 'novo@email.t', '52998224725',
  '{"postalCode":"69000000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":"10","complement":null}');
RESET ROLE;
SELECT is((SELECT row(email, tax_identity->>'taxId', address->>'city')::text FROM public.users WHERE uid = 'walkin'),
  row('novo@email.t', '52998224725', 'Manaus')::text, 'whoever manages customers edits e-mail, CPF and address');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('manager');
SELECT public.update_customer_profile('org', 'c_walkin', '', '', NULL);
RESET ROLE;
SELECT is((SELECT row(email, tax_identity, address)::text FROM public.users WHERE uid = 'walkin'),
  row(NULL::text, NULL::jsonb, NULL::jsonb)::text, 'empty values clear the profile');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('manager');
SELECT throws_ok($$SELECT public.update_customer_profile('org', 'c_claimed', 'x@t', '', NULL)$$,
  '42501', NULL, 'a customer with their own account keeps their own data');

RESET ROLE;
INSERT INTO public.users (uid, email, display_name, email_verified, mobile, tax_identity, completion_completed, created_at, updated_at) VALUES
  ('with_cpf', NULL, 'Has CPF', false, '5583944440000', '{"kind":"individual","taxId":"52998224725"}', false, now(), now());
INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES
  ('org', 'c_with_cpf', 'with_cpf', now(), now());

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('manager');
SELECT throws_ok($$SELECT public.update_customer_profile('org', 'c_walkin', '', '52998224725', NULL)$$,
  '23505', NULL, 'a CPF belongs to one customer of the establishment');

SELECT pg_temp.act_as('owner');
RESET ROLE;
INSERT INTO public.data_imports (org_id, id, source, entity, status, plan, summary, created_by)
VALUES ('org', 'imp4', 'cashbarber', 'customers', 'preview', '[
  {"op":"create","externalId":"9","name":"Has CPF","mobile":"5583955550000","email":"cpf@t","birthDate":null,"taxId":"52998224725","address":null}
]', '{}', 'owner');
SET LOCAL ROLE authenticated;
SELECT is(public.apply_customer_import('org', 'imp4'),
  '{"created":0,"filled":1,"linked":0,"skipped":0,"overQuota":0}'::jsonb, 'an imported customer with a known CPF completes that customer');
RESET ROLE;
SELECT is((SELECT email FROM public.users WHERE uid = 'with_cpf'), 'cpf@t', 'the customer found by CPF gets the blanks filled');

SELECT * FROM finish();
ROLLBACK;
