BEGIN;
SELECT plan(7);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

SELECT results_eq(
  $$ SELECT public, file_size_limit, allowed_mime_types FROM storage.buckets WHERE id = 'org-logos' $$,
  $$ VALUES (true, 262144::bigint, ARRAY['image/png', 'image/jpeg', 'image/webp']) $$,
  'org-logos is public, 256 KB, png/jpeg/webp only');

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('owner-l', 'o@l', 'Owner', true, false, now(), now()),
  ('mgr-l', 'm@l', 'Manager', true, false, now(), now()),
  ('recep-l', 'r@l', 'Recep', true, false, now(), now()),
  ('owner-x', 'x@l', 'Other', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('org-l', 'org-l', 'Org L', 'org-l', 'barbershop', 'owner-l', '{}', now(), now()),
  ('org-x', 'org-x', 'Org X', 'org-x', 'barbershop', 'owner-x', '{}', now(), now());
INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, joined_at, permissions, updated_at) VALUES
  ('org-l', 'org-l_owner-l', 'owner-l', 'owner', 'active', now(), private.default_permissions('owner'), now()),
  ('org-l', 'org-l_mgr-l', 'mgr-l', 'manager', 'active', now(), private.default_permissions('manager'), now()),
  ('org-l', 'org-l_recep-l', 'recep-l', 'receptionist', 'active', now(), private.default_permissions('receptionist'), now()),
  ('org-x', 'org-x_owner-x', 'owner-x', 'owner', 'active', now(), private.default_permissions('owner'), now());

SELECT set_config('storage.allow_delete_query', 'true', true);
SET LOCAL ROLE authenticated;

SELECT pg_temp.as_user('mgr-l');
SELECT lives_ok($$ INSERT INTO storage.objects (bucket_id, name) VALUES ('org-logos', 'org-l/logo-1.webp') $$,
  'manager uploads the org logo');
SELECT lives_ok($$ DELETE FROM storage.objects WHERE bucket_id = 'org-logos' AND name = 'org-l/logo-1.webp' $$,
  'manager deletes the org logo');
SELECT lives_ok($$ INSERT INTO storage.objects (bucket_id, name) VALUES ('org-logos', 'org-l/logo-2.webp') $$,
  'manager uploads again');

SELECT pg_temp.as_user('recep-l');
SELECT throws_ok($$ INSERT INTO storage.objects (bucket_id, name) VALUES ('org-logos', 'org-l/logo-3.webp') $$,
  '42501', NULL, 'member without canManageOperators cannot upload');
DELETE FROM storage.objects WHERE bucket_id = 'org-logos' AND name = 'org-l/logo-2.webp';

SELECT pg_temp.as_user('owner-x');
SELECT throws_ok($$ INSERT INTO storage.objects (bucket_id, name) VALUES ('org-logos', 'org-l/logo-4.webp') $$,
  '42501', NULL, 'another org cannot upload into this org folder');
DELETE FROM storage.objects WHERE bucket_id = 'org-logos' AND name = 'org-l/logo-2.webp';

RESET ROLE;
SELECT is((SELECT count(*)::int FROM storage.objects WHERE bucket_id = 'org-logos' AND name = 'org-l/logo-2.webp'), 1,
  'neither the member nor the other org deleted the logo');

SELECT * FROM finish();
ROLLBACK;
