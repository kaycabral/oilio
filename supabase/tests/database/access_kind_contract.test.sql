-- The legacy role columns are gone; access_kind is the only access label (20270203100000_access_kind_contract.sql).
BEGIN;
SELECT plan(5);

SELECT hasnt_column('public', 'memberships', 'role', 'memberships has no role column');
SELECT hasnt_column('public', 'invites', 'role', 'invites has no role column');
SELECT hasnt_column('public', 'member_funnel_events', 'role', 'member_funnel_events has no role column');

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('akc-owner', 'o@t', 'Owner', true, false, now(), now()),
  ('akc-member', 'm@t', 'Member', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('akc-org', 'akc-org', 'Org', 'akc-org', 'barbershop', 'akc-owner', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('akc-org', 'akc-org_akc-member', 'akc-member', 'receptionist', 'active', now(), '{}', now());

UPDATE public.memberships SET access_kind = 'member_operator' WHERE id = 'akc-org_akc-member';
SELECT results_eq($$ SELECT access_kind, role_id FROM public.memberships WHERE id = 'akc-org_akc-member' $$,
  $$ VALUES ('member_operator'::text, 'member_operator'::text) $$,
  'changing access_kind moves the member to that default role');

SELECT throws_ok($$ UPDATE public.memberships SET access_kind = 'owner' WHERE id = 'akc-org_akc-member' $$,
  '42501', 'owner_role_reserved', 'access_kind owner stays reserved to the org owner');

SELECT * FROM finish();
ROLLBACK;
