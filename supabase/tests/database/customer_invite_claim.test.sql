-- Customer invite claim (20261205120000_customer_invite_claim.sql): the front
-- desk's customer row is folded into the account that opens the invite, without
-- duplicating the customer and without taking over another account's WhatsApp.
BEGIN;
SELECT plan(27);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

CREATE FUNCTION pg_temp.h(raw text) RETURNS text LANGUAGE sql AS $$
  SELECT encode(extensions.digest(raw, 'sha256'), 'hex');
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, mobile, birth_date, completion_completed, claimed_at, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, '5511900000001', '1980-01-01', true, now(), now(), now()),
  ('newbie', 'n@t', 'Google Name', true, NULL, NULL, false, now(), now(), now()),
  ('other', 'x@t', 'Other', true, '5511900000004', '1990-01-01', true, now(), now(), now()),
  ('outsider', 'z@t', 'Outsider', true, NULL, NULL, false, now(), now(), now());

INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());

INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, created_at, updated_at)
SELECT 'org', v.id, v.id, v.id, 'America/Sao_Paulo', 'fixed', 'informal',
       '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', now(), now()
FROM (VALUES ('u1'), ('u2')) AS v(id);

INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at)
VALUES ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now());

INSERT INTO public.customers (org_id, id, user_id, home_unit_id, created_at, updated_at) VALUES
  ('org', 'own', 'owner', 'u1', now(), now());

SELECT pg_temp.as_user('owner');
SET LOCAL ROLE authenticated;

SELECT is(
  (SELECT has_account FROM public.issue_customer_invite('org', 'u2', '5511900000001', pg_temp.h('tok-own'), 'Owner')),
  true, 'inviting a WhatsApp whose account is already a customer reuses that customer');

CREATE TEMP TABLE issued (k text, customer_id text, has_account boolean);
GRANT ALL ON issued TO authenticated;

INSERT INTO issued SELECT 'owner-second', * FROM public.issue_customer_invite('org', 'u2', '5511900000002', pg_temp.h('tok-a'), 'Owner Desk', '1980-01-01');
INSERT INTO issued SELECT 'newbie', * FROM public.issue_customer_invite('org', 'u2', '5511900000003', pg_temp.h('tok-b'), 'Maria Desk', '1995-05-05');
INSERT INTO issued SELECT 'taken', * FROM public.issue_customer_invite('org', 'u2', '5511900000004', pg_temp.h('tok-c'));

RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.customers WHERE org_id = 'org' AND user_id = 'owner'), 1,
  'no duplicate customer for the existing account');
SELECT is((SELECT home_unit_id FROM public.customers WHERE id = 'own'), 'u1', 'the existing home unit is kept');
SELECT isnt((SELECT claim_token_hash FROM public.customers WHERE id = 'own'), NULL, 'a claim is issued even when the WhatsApp has an account');
SELECT is((SELECT has_account FROM issued WHERE k = 'newbie'), false, 'a new WhatsApp registers a placeholder');
SELECT is((SELECT c.home_unit_id FROM public.customers c JOIN issued i ON i.customer_id = c.id WHERE i.k = 'newbie'),
  'u2', 'the placeholder belongs to the inviting unit');

INSERT INTO public.orders (org_id, id, unit_id, customer_id, status, discount_cents, subtotal_cents, total_cents, items, created_at, updated_at)
SELECT 'org', 'o1', 'u2', customer_id, 'open', 0, 0, 0, '[]', now(), now() FROM issued WHERE k = 'owner-second';

SELECT pg_temp.as_user('outsider');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.issue_customer_invite('org', 'u1', '5511900000009', pg_temp.h('x'), 'X') $$,
  '42501', NULL, 'a non-member cannot issue customer invites');
SELECT is((SELECT outcome FROM public.claim_customer_invite('org', (SELECT customer_id FROM issued WHERE k = 'newbie'), 'wrong')),
  'invalid', 'a wrong token claims nothing');

SELECT pg_temp.as_user('owner');
SELECT is((SELECT outcome FROM public.claim_customer_invite('org', (SELECT customer_id FROM issued WHERE k = 'owner-second'), 'tok-a')),
  'claimed', 'an existing customer claims a second placeholder');
RESET ROLE;
SELECT is((SELECT customer_id FROM public.orders WHERE id = 'o1'), 'own', 'the placeholder order moves to the existing customer');
SELECT is((SELECT count(*)::int FROM public.customers WHERE id = (SELECT customer_id FROM issued WHERE k = 'owner-second')), 0,
  'the placeholder customer is merged away');
SELECT is((SELECT count(*)::int FROM public.users WHERE mobile = '5511900000002'), 0, 'the orphan stub user is removed');
SELECT is((SELECT mobile FROM public.users WHERE uid = 'owner'), '5511900000001', 'a completed profile is not overwritten');

SELECT pg_temp.as_user('newbie');
SET LOCAL ROLE authenticated;
SELECT is((SELECT outcome FROM public.claim_customer_invite('org', (SELECT customer_id FROM issued WHERE k = 'newbie'), 'tok-b')),
  'claimed', 'a new account claims its placeholder');
SELECT is((SELECT outcome FROM public.claim_customer_invite('org', (SELECT customer_id FROM issued WHERE k = 'newbie'), 'tok-b')),
  'already_linked', 'claiming again is idempotent');
RESET ROLE;
SELECT is((SELECT user_id FROM public.customers WHERE id = (SELECT customer_id FROM issued WHERE k = 'newbie')), 'newbie',
  'the placeholder customer is relinked to the account');
SELECT is((SELECT row(display_name, mobile, birth_date)::text FROM public.users WHERE uid = 'newbie'),
  row('Maria Desk', '5511900000003', '1995-05-05')::text, 'what the front desk typed prefills the profile');
SELECT is((SELECT claim_token_hash FROM public.customers WHERE id = (SELECT customer_id FROM issued WHERE k = 'newbie')), NULL,
  'the claim is single use');

SELECT pg_temp.as_user('outsider');
SET LOCAL ROLE authenticated;
SELECT is((SELECT outcome FROM public.claim_customer_invite('org', (SELECT customer_id FROM issued WHERE k = 'newbie'), 'tok-b')),
  'invalid', 'a used claim cannot be taken by someone else');
SELECT is((SELECT outcome FROM public.claim_customer_invite('org', (SELECT customer_id FROM issued WHERE k = 'taken'), 'tok-c')),
  'claimed', 'the token holder claims even when another account uses the same WhatsApp');
SELECT is((SELECT user_id FROM public.customers WHERE id = (SELECT customer_id FROM issued WHERE k = 'taken')), 'outsider',
  'the claimed row is linked to the token holder');

RESET ROLE;
UPDATE public.customers SET claim_expires_at = now() - interval '1 minute' WHERE id = 'own';
SELECT pg_temp.as_user('newbie');
SET LOCAL ROLE authenticated;
SELECT is((SELECT outcome FROM public.claim_customer_invite('org', 'own', 'tok-own')), 'expired', 'an expired claim is refused');
RESET ROLE;
UPDATE public.customers SET claim_expires_at = now() + interval '1 day' WHERE id = 'own';
SELECT pg_temp.as_user('newbie');
SET LOCAL ROLE authenticated;
SELECT is((SELECT outcome FROM public.claim_customer_invite('org', 'own', 'tok-own')), 'joined',
  'a row of another account is never handed over: the holder joins as their own customer');
RESET ROLE;
SELECT is((SELECT user_id FROM public.customers WHERE id = 'own'), 'owner', 'the other account keeps its customer row');

SELECT lives_ok($$ INSERT INTO public.users (uid, email, display_name, email_verified, mobile, birth_date, completion_completed, claimed_at, created_at, updated_at)
  VALUES ('twin', 't@t', 'Twin', true, '5511900000001', '1990-01-01', true, now(), now(), now()) $$,
  'two accounts may share a WhatsApp');

SELECT pg_temp.as_user('owner');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$ SELECT public.register_customer('org', 'Dup', '5511900000003') $$,
  '23505', NULL, 'within an org the WhatsApp still dedupes the registered customers');

RESET ROLE;
SELECT throws_ok($$ UPDATE public.customers SET claim_token_hash = 'x', claim_expires_at = NULL WHERE id = 'own' $$,
  '23514', NULL, 'a claim always carries its expiry');

SELECT * FROM finish();
ROLLBACK;
