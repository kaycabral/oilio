-- Catalog products no longer contribute to the shared base, so nothing is left
-- to reconcile: a GTIN the base does not know is queued for enrichment (#242).
-- Items still flagged pending keep their gtin14 and go to the enrichment queue.

INSERT INTO public.product_enrichment_queue (gtin14)
SELECT DISTINCT gtin14
FROM public.catalog_items
WHERE reconciliation_pending AND gtin14 ~ '^[0-9]{14}$'
ON CONFLICT (gtin14) DO NOTHING;

ALTER TABLE public.catalog_items
  DROP CONSTRAINT catalog_items_kind_shape,
  DROP COLUMN reconciliation_pending,
  DROP COLUMN reconciliation_last_attempt,
  ADD CONSTRAINT catalog_items_kind_shape CHECK (
    (kind = 'service' AND duration_minutes IS NOT NULL AND sku IS NULL AND gtin14 IS NULL
      AND unit_stock = '{}'::jsonb)
    OR (kind = 'product' AND duration_minutes IS NULL)
  );
