SELECT cron.schedule('product-enrichment-wake', '*/5 * * * *',
  $$ SELECT private.wake_product_enrichment() $$);
