-- IBGE city codes (20261231200000_ibge_cities.sql): the official table and the
-- lookup by state and city name that spares the user from typing the code.
BEGIN;
SELECT plan(5);

SELECT cmp_ok((SELECT count(*)::int FROM public.ibge_cities), '>=', 5570,
  'every Brazilian city is in the table');
SELECT is(private.ibge_city_code('sp', 'SAO PAULO'), '3550308',
  'accents and case do not matter');
SELECT is(private.ibge_city_code('RO', 'Alta Floresta D Oeste'), '1100015',
  'punctuation does not matter');
SELECT is(private.ibge_city_code('RJ', 'São Paulo'), NULL,
  'the state must match');

SET LOCAL ROLE anon;
SELECT is((SELECT name FROM public.ibge_cities WHERE code = '1302603'), 'Manaus',
  'the table is public reference data');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
