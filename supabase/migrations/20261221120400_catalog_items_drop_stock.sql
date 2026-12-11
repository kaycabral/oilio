-- Stock lives per unit in unit_stock since 20261216100000_unit_stock.sql; the
-- old column stayed only so the previous app version kept working during that
-- deploy (#270). A product whose count is still only in the old column (none
-- expected) gets it in its first unit before the column goes.

UPDATE public.catalog_items
SET unit_stock = jsonb_build_object(unit_ids ->> 0, stock)
WHERE kind = 'product' AND stock IS NOT NULL AND stock <> 0 AND unit_stock = '{}'::jsonb;

ALTER TABLE public.catalog_items DROP COLUMN stock;
