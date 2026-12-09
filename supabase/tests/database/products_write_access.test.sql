-- The shared product base (20261219130000_products_service_write.sql): every
-- signed-in user reads it; only the service role writes it.
BEGIN;
SELECT plan(6);

CREATE FUNCTION pg_temp.as_user(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated',
                      'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('reader-pw', 'r@pw', 'Reader', true, false, now(), now());
INSERT INTO public.products (gtin14, name, source, name_score) VALUES
  ('07899000000021', 'Leite Ninho 400g', 'external', 90);

SET LOCAL ROLE authenticated;
SELECT pg_temp.as_user('reader-pw');

SELECT is((SELECT name FROM public.products WHERE gtin14 = '07899000000021'), 'Leite Ninho 400g',
  'a signed-in user reads the shared base');
SELECT throws_ok($$ INSERT INTO public.products (gtin14, name, source) VALUES ('07899000000022', 'x', 'org-contributed') $$,
  '42501', NULL, 'a signed-in user cannot add a product');
SELECT throws_ok($$ UPDATE public.products SET name = 'Hacked' WHERE gtin14 = '07899000000021' $$,
  '42501', NULL, 'a signed-in user cannot rename a product');
SELECT throws_ok($$ DELETE FROM public.products WHERE gtin14 = '07899000000021' $$,
  '42501', NULL, 'a signed-in user cannot delete a product');

RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$ UPDATE public.products SET name = 'Hacked' WHERE gtin14 = '07899000000021' $$,
  '42501', NULL, 'anon cannot rename a product');

RESET ROLE;
SELECT is((SELECT name FROM public.products WHERE gtin14 = '07899000000021'), 'Leite Ninho 400g',
  'the product keeps its name');

SELECT * FROM finish();
ROLLBACK;
