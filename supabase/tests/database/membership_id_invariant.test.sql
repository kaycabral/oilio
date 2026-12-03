BEGIN;
SELECT plan(2);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner', 'o@t', 'Owner', true, true, now(), now()),
  ('other', 'x@t', 'Other', true, true, now(), now());

INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org', 'org', 'Org', 'org', 'barbershop', 'owner', '{}', now(), now());

SELECT lives_ok(
  $$INSERT INTO public.memberships (org_id, id, user_id, role, status, joined_at, permissions, updated_at)
    VALUES ('org', 'org_owner', 'owner', 'owner', 'active', now(), private.default_permissions('owner'), now())$$,
  'membership id built from org and user is accepted');

SELECT throws_ok(
  $$UPDATE public.memberships SET user_id = 'other' WHERE id = 'org_owner'$$,
  '23514', NULL,
  'moving a membership to another user without rebuilding its id is rejected');

SELECT * FROM finish();
ROLLBACK;
