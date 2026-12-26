-- Background import (20261215110000_import_queue.sql): only the owner starts
-- one at a time, the source session lives in Vault only while reading, the
-- worker RPCs are reserved to the service role, and closing or discarding an
-- import deletes the session.
BEGIN;
SELECT plan(20);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now(), now()),
  ('manager', 'm@t', 'Manager', true, true, now(), now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org', 'org_manager', 'manager', 'manager', 'active', now(), private.default_permissions('manager'), now());

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

CREATE TEMP TABLE started (id text);
GRANT ALL ON started TO authenticated, service_role;

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('manager');
SELECT throws_ok($$SELECT public.start_customer_import('org', 'session-1')$$, '42501', NULL,
  'a manager cannot start an import');

SELECT pg_temp.act_as('owner');
SELECT throws_ok($$SELECT public.start_customer_import('org', '  ')$$, '22023', NULL,
  'an import needs a session');
INSERT INTO started SELECT public.start_customer_import('org', 'session-1');
SELECT throws_ok($$SELECT public.start_customer_import('org', 'session-2')$$, '55006', NULL,
  'one import reads at a time');
SELECT is((SELECT status FROM public.data_imports WHERE id = (SELECT id FROM started)), 'reading',
  'the owner sees the import reading');
SELECT throws_ok($$SELECT public.import_job_context('org', (SELECT id FROM started))$$, '42501', NULL,
  'the owner cannot read the worker context');
SELECT throws_ok($$SELECT public.import_job_take(10)$$, '42501', NULL,
  'the owner cannot take queue messages');
SELECT throws_ok($$SELECT public.import_job_dispatch_token()$$, '42501', NULL,
  'the owner cannot read the dispatch token');
RESET ROLE;

SELECT is((SELECT decrypted_secret FROM vault.decrypted_secrets s JOIN public.data_imports d
  ON d.token_secret_id = s.id WHERE d.id = (SELECT id FROM started)), 'session-1',
  'the session is kept in Vault');
SELECT is((SELECT count(*)::int FROM pgmq.q_data_imports
  WHERE message->>'kind' = 'list' AND message->>'importId' = (SELECT id FROM started)), 1,
  'starting queues the list');

SET LOCAL ROLE service_role;
SELECT is(public.import_job_context('org', (SELECT id FROM started))->>'token', 'session-1',
  'the worker reads the session from the context');
SELECT public.import_job_save_plan('org', (SELECT id FROM started),
  '[{"op":"create","externalId":"1","name":"A","mobile":"5583900000001","email":null,"birthDate":null,"taxId":null,"address":null},
    {"op":"create","externalId":"2","name":"B","mobile":"5583900000002","email":null,"birthDate":null,"taxId":null,"address":null}]',
  '{"total":2}', '[["1"],["2"]]');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM pgmq.q_data_imports WHERE message->>'kind' = 'details'), 2,
  'the plan queues one message per chunk');

SET LOCAL ROLE service_role;
SELECT public.import_job_attach('org', (SELECT id FROM started),
  '{"1":{"postalCode":"69000000","state":"AM","city":"Manaus","neighborhood":"Centro","street":"Rua A","number":null,"complement":null}}');
RESET ROLE;
SELECT is((SELECT status || ':' || details_done || '/' || details_total FROM public.data_imports
  WHERE id = (SELECT id FROM started)), 'reading:1/2', 'each chunk advances the progress');

SET LOCAL ROLE service_role;
SELECT public.import_job_attach('org', (SELECT id FROM started), '{}');
RESET ROLE;
SELECT is((SELECT status || ':' || (token_secret_id IS NULL)::text FROM public.data_imports
  WHERE id = (SELECT id FROM started)), 'preview:true', 'the last chunk opens the preview');
SELECT is((SELECT count(*)::int FROM vault.secrets WHERE name LIKE 'data-import:org:%'), 0,
  'the preview deletes the session');
SELECT is((SELECT plan->0->'address'->>'city' FROM public.data_imports WHERE id = (SELECT id FROM started)),
  'Manaus', 'the addresses read land in the plan');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
SELECT public.discard_data_import('org', (SELECT id FROM started));
DELETE FROM started;
INSERT INTO started SELECT public.start_customer_import('org', 'session-3');
RESET ROLE;

SET LOCAL ROLE service_role;
SELECT public.import_job_fail('org', (SELECT id FROM started), 'session_expired');
RESET ROLE;
SELECT is((SELECT status || ':' || failure FROM public.data_imports WHERE id = (SELECT id FROM started)),
  'failed:session_expired', 'a failure closes the import with its reason');
SELECT is((SELECT count(*)::int FROM vault.secrets WHERE name LIKE 'data-import:org:%'), 0,
  'a failure deletes the session');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner');
DELETE FROM started;
INSERT INTO started SELECT public.start_customer_import('org', 'session-4');
SELECT public.discard_data_import('org', (SELECT id FROM started));
RESET ROLE;
SELECT is((SELECT status FROM public.data_imports WHERE id = (SELECT id FROM started)), 'discarded',
  'the owner cancels an import still reading');
SELECT is((SELECT count(*)::int FROM vault.secrets WHERE name LIKE 'data-import:org:%'), 0,
  'cancelling deletes the session');

SET LOCAL ROLE service_role;
SELECT is(public.import_job_context('org', (SELECT id FROM started)), NULL,
  'a message of a cancelled import finds no context');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
