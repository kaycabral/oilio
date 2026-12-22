-- Product enrichment wake-up moves into the database (the app host is front
-- only). The private Edge Function enrich-products is woken through pg_net with
-- its own token kept in Vault (oilio_enrich_token, set by CI in production; no
-- token, no call) and the base URL shared with the import worker
-- (oilio_functions_url). A cron every 15 minutes wakes it only when something in
-- the queue is due, and request_product_enrichment wakes it right after a new
-- GTIN enters the queue.
--
-- Placeholder rename: once the shared base names a product, every scanned
-- catalog item still carrying the placeholder ('Produto ' + the code without a
-- leading zero) takes the new name, across orgs. A name an org typed is never
-- touched.

CREATE FUNCTION private.set_enrich_token(p_token text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_token IS NULL OR length(p_token) < 32 THEN
    RAISE EXCEPTION 'invalid enrich token' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'oilio_enrich_token') THEN
    PERFORM vault.update_secret(
      (SELECT id FROM vault.secrets WHERE name = 'oilio_enrich_token'), p_token);
  ELSE
    PERFORM vault.create_secret(p_token, 'oilio_enrich_token',
      'wakes the product enrichment function; production sets it on deploy');
  END IF;
END
$$;

CREATE FUNCTION private.wake_product_enrichment(p_gtin14 text DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_url text := private.vault_secret('oilio_functions_url');
  v_token text := private.vault_secret('oilio_enrich_token');
BEGIN
  IF v_url IS NULL OR v_token IS NULL OR v_token = '' THEN
    RETURN false;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.product_enrichment_queue
    WHERE next_attempt_at <= now() AND (p_gtin14 IS NULL OR gtin14 = p_gtin14)
  ) THEN
    RETURN false;
  END IF;
  PERFORM net.http_post(
    url := v_url || '/functions/v1/enrich-products',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-oilio-enrich-token', v_token),
    body := CASE WHEN p_gtin14 IS NULL THEN '{}'::jsonb
                 ELSE jsonb_build_object('gtin14', p_gtin14) END,
    timeout_milliseconds := 120000);
  RETURN true;
END
$$;

CREATE OR REPLACE FUNCTION public.request_product_enrichment(p_org_id text, p_gtin14 text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.can(p_org_id, 'canManageCatalog') THEN
    RAISE EXCEPTION 'not allowed to manage the catalog' USING ERRCODE = '42501';
  END IF;
  IF p_gtin14 IS NULL OR p_gtin14 !~ '^[0-9]{14}$' THEN
    RAISE EXCEPTION 'gtin14 must have 14 digits' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.products WHERE gtin14 = p_gtin14 AND name_score >= 75) THEN
    RETURN false;
  END IF;
  INSERT INTO public.product_enrichment_queue (gtin14) VALUES (p_gtin14)
  ON CONFLICT (gtin14) DO NOTHING;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  PERFORM private.wake_product_enrichment(p_gtin14);
  RETURN true;
END
$$;

CREATE FUNCTION private.scan_placeholder_name(p_gtin14 text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT 'Produto ' || CASE WHEN left(p_gtin14, 1) = '0' THEN substr(p_gtin14, 2) ELSE p_gtin14 END
$$;

CREATE FUNCTION private.rename_scan_placeholders() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_placeholder text := private.scan_placeholder_name(NEW.gtin14);
BEGIN
  IF NEW.name IS NULL OR btrim(NEW.name) = '' OR NEW.name = v_placeholder THEN
    RETURN NULL;
  END IF;
  UPDATE public.catalog_items
  SET name = NEW.name
  WHERE kind = 'product' AND gtin14 = NEW.gtin14 AND name = v_placeholder;
  RETURN NULL;
END
$$;

CREATE TRIGGER products_rename_scan_placeholders
AFTER INSERT OR UPDATE OF name ON public.products
FOR EACH ROW EXECUTE FUNCTION private.rename_scan_placeholders();

SELECT cron.schedule('product-enrichment-wake', '*/15 * * * *',
  $$ SELECT private.wake_product_enrichment() $$);

REVOKE ALL ON FUNCTION private.set_enrich_token(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.wake_product_enrichment(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.scan_placeholder_name(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.rename_scan_placeholders() FROM PUBLIC;

REVOKE EXECUTE ON FUNCTION public.request_product_enrichment(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_product_enrichment(text, text) TO authenticated, service_role;
