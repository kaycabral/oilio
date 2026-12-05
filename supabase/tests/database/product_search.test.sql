-- Product name search (20261201210100_search_products.sql): trigram similarity,
-- best match first, signed-in only.
BEGIN;
SELECT plan(4);

INSERT INTO public.products (gtin14, name, source) VALUES
  ('07891000100990', 'Leite Ninho 400g zq', 'official'),
  ('07891000100991', 'Biscoito Recheado zq', 'official');

SELECT set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-000000000000', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT results_eq($$ SELECT name FROM public.search_products('ninho zq', 5) WHERE name LIKE '%zq' $$,
  $$ VALUES ('Leite Ninho 400g zq') $$, 'a partial name finds the product');
SELECT results_eq($$ SELECT name FROM public.search_products('leit ninho zq', 5) WHERE name LIKE '%zq' $$,
  $$ VALUES ('Leite Ninho 400g zq') $$, 'a misspelled name still finds it');
SELECT is((SELECT count(*)::int FROM public.search_products('ninho zq', 0)), 0, 'the limit is honoured');

RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$ SELECT * FROM public.search_products('ninho', 5) $$, '42501', NULL,
  'anon cannot search the product base');

SELECT * FROM finish();
ROLLBACK;
