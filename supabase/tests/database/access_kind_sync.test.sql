-- access_kind mirrors the legacy role column during the expand step (20270131100000_access_kind_expand.sql).
BEGIN;
SELECT plan(9);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('ak-owner', 'o@t', 'Owner', true, false, now(), now()),
  ('ak-legacy', 'l@t', 'Legacy', true, false, now(), now()),
  ('ak-new', 'n@t', 'New', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('ak-org', 'ak-org', 'Org', 'ak-org', 'barbershop', 'ak-owner', '{}', now(), now());

INSERT INTO public.invites (org_id, id, role, token_hash, expires_at, status, invited_by, created_at, updated_at) VALUES
  ('ak-org', 'inv-legacy', 'receptionist', 'h1', now() + interval '1 day', 'pending', 'ak-owner', now(), now());
INSERT INTO public.invites (org_id, id, access_kind, token_hash, expires_at, status, invited_by, created_at, updated_at) VALUES
  ('ak-org', 'inv-new', 'manager', encode(extensions.digest('tok', 'sha256'), 'hex'), now() + interval '1 day', 'pending', 'ak-owner', now(), now());

SELECT results_eq($$ SELECT role, access_kind FROM public.invites WHERE id = 'inv-legacy' $$,
  $$ VALUES ('receptionist'::text, 'receptionist'::text) $$, 'a legacy invite insert fills access_kind');
SELECT results_eq($$ SELECT role, access_kind FROM public.invites WHERE id = 'inv-new' $$,
  $$ VALUES ('manager'::text, 'manager'::text) $$, 'a new invite insert fills role');

UPDATE public.invites SET role = 'manager' WHERE id = 'inv-legacy';
SELECT is((SELECT access_kind FROM public.invites WHERE id = 'inv-legacy'), 'manager',
  'a legacy role update moves access_kind');

SELECT results_eq($$ SELECT outcome, role, access_kind FROM public.invite_preview('ak-org', 'inv-new', 'tok') $$,
  $$ VALUES ('pending'::text, 'manager'::text, 'manager'::text) $$, 'invite_preview returns both columns');

INSERT INTO public.member_funnel_events (org_id, event, role, ts) VALUES ('ak-org', 'member_invite_issued', 'receptionist', now());
INSERT INTO public.member_funnel_events (org_id, event, access_kind, ts) VALUES ('ak-org', 'member_invite_accepted', 'manager', now());
SELECT results_eq($$ SELECT event, role, access_kind FROM public.member_funnel_events WHERE org_id = 'ak-org' ORDER BY event $$,
  $$ VALUES ('member_invite_accepted'::text, 'manager'::text, 'manager'::text),
            ('member_invite_issued'::text, 'receptionist'::text, 'receptionist'::text) $$,
  'funnel events keep both columns equal');

INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('ak-org', 'ak-org_ak-owner', 'ak-owner', 'owner', 'active', now(), '{}', now()),
  ('ak-org', 'ak-org_ak-new', 'ak-new', 'receptionist', 'active', now(), '{}', now());
INSERT INTO public.memberships (org_id, id, user_id, role, status, joined_at, permissions, updated_at) VALUES
  ('ak-org', 'ak-org_ak-legacy', 'ak-legacy', 'member_operator', 'active', now(), '{}', now());

SELECT results_eq($$ SELECT user_id, role, access_kind FROM public.memberships WHERE org_id = 'ak-org' ORDER BY user_id $$,
  $$ VALUES ('ak-legacy'::text, 'member_operator'::text, 'member_operator'::text),
            ('ak-new'::text, 'receptionist'::text, 'receptionist'::text),
            ('ak-owner'::text, 'owner'::text, 'owner'::text) $$,
  'memberships fill whichever column the writer left out');

UPDATE public.memberships SET role = 'manager' WHERE id = 'ak-org_ak-legacy';
SELECT results_eq($$ SELECT role, access_kind, role_id FROM public.memberships WHERE id = 'ak-org_ak-legacy' $$,
  $$ VALUES ('manager'::text, 'manager'::text, 'manager'::text) $$,
  'a legacy role update moves access_kind and the role');

UPDATE public.memberships SET access_kind = 'member_operator' WHERE id = 'ak-org_ak-new';
SELECT results_eq($$ SELECT role, access_kind, role_id FROM public.memberships WHERE id = 'ak-org_ak-new' $$,
  $$ VALUES ('member_operator'::text, 'member_operator'::text, 'member_operator'::text) $$,
  'an access_kind update moves role and the role');

SELECT throws_ok($$ UPDATE public.memberships SET access_kind = 'owner' WHERE id = 'ak-org_ak-new' $$,
  '42501', 'owner_role_reserved', 'access_kind owner stays reserved to the org owner');

SELECT * FROM finish();
ROLLBACK;
