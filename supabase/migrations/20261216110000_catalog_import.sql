-- Catalog import (categories, services, products) from another system, into
-- the unit the owner is working in. The background worker reads the source and
-- stores the normalized items as the plan, with the stock of every branch of the
-- source. The owner reviews each item (create it, link it to an item the org
-- already has, or leave it out) and picks the branch whose stock comes into the
-- unit; apply_catalog_import runs those choices in one transaction.
-- Linking never changes the org's item: its name, price and group stay. Only a
-- created item takes the source's data. import_links remembers each link, so
-- importing again suggests the same item instead of a duplicate.

ALTER TABLE public.data_imports DROP CONSTRAINT data_imports_entity_check;
ALTER TABLE public.data_imports ADD CONSTRAINT data_imports_entity_check
  CHECK (entity = ANY (ARRAY['customers', 'catalog']));
ALTER TABLE public.data_imports ADD CONSTRAINT data_imports_catalog_has_unit
  CHECK (entity <> 'catalog' OR home_unit_id IS NOT NULL);

CREATE FUNCTION private.catalog_quota_left(p_org_id text, p_quota text) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN private.org_runs_paid(p_org_id) THEN NULL
    ELSE greatest(0, private.free_limit(p_quota) - CASE p_quota
      WHEN 'categories' THEN (SELECT count(*) FROM public.categories
        WHERE org_id = p_org_id AND archived_at IS NULL)
      ELSE (SELECT count(*) FROM public.catalog_items
        WHERE org_id = p_org_id AND archived_at IS NULL) END)::integer END
$$;

CREATE FUNCTION public.start_catalog_import(p_org_id text, p_session text, p_unit_id text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  new_import text := gen_random_uuid()::text;
  v_secret uuid;
BEGIN
  IF NOT private.is_owner(p_org_id) THEN
    RAISE EXCEPTION 'owner required' USING ERRCODE = '42501';
  END IF;
  IF nullif(btrim(p_session), '') IS NULL THEN
    RAISE EXCEPTION 'session required' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.units
    WHERE org_id = p_org_id AND id = p_unit_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'unit not found' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.data_imports WHERE org_id = p_org_id AND status = 'reading') THEN
    RAISE EXCEPTION 'an import is already reading' USING ERRCODE = '55006';
  END IF;

  v_secret := vault.create_secret(p_session, 'data-import:' || p_org_id || ':' || new_import,
    'source session of an import while it reads');
  INSERT INTO public.data_imports (org_id, id, source, entity, status, summary, home_unit_id,
    created_by, token_secret_id)
  VALUES (p_org_id, new_import, 'cashbarber', 'catalog', 'reading', '{}', p_unit_id,
    private.current_uid(), v_secret);

  PERFORM pgmq.send('data_imports',
    jsonb_build_object('kind', 'catalog', 'orgId', p_org_id, 'importId', new_import));
  PERFORM private.wake_import_worker();
  RETURN new_import;
END
$$;

-- p_choices: [{ "entity": "category"|"service"|"product", "externalId": "…",
--   "action": "create"|"link"|"skip", "localId": "…" (link only) }]
-- An item of the plan without a choice is left out.
CREATE FUNCTION public.apply_catalog_import(
  p_org_id text, p_import_id text, p_branch_id text, p_choices jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  imp public.data_imports;
  entry jsonb;
  choice jsonb;
  ent text;
  ext text;
  local text;
  categories jsonb := '{}'::jsonb;
  stock numeric;
  created int := 0;
  linked int := 0;
  skipped int := 0;
  over_quota int := 0;
  items_left integer;
  categories_left integer;
BEGIN
  IF NOT private.is_owner(p_org_id) THEN
    RAISE EXCEPTION 'owner required' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_choices) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'choices must be an array' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO imp FROM public.data_imports
  WHERE org_id = p_org_id AND id = p_import_id FOR UPDATE;
  IF NOT FOUND OR imp.entity <> 'catalog' THEN
    RAISE EXCEPTION 'import not found' USING ERRCODE = 'P0002';
  END IF;
  IF imp.status <> 'preview' THEN
    RAISE EXCEPTION 'import already %', imp.status USING ERRCODE = '55000';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('catalog-import:' || p_org_id));
  items_left := private.catalog_quota_left(p_org_id, 'catalogItems');
  categories_left := private.catalog_quota_left(p_org_id, 'categories');

  FOR entry IN
    SELECT value FROM jsonb_array_elements(imp.plan)
    ORDER BY CASE value->>'entity' WHEN 'category' THEN 0 ELSE 1 END
  LOOP
    ent := entry->>'entity';
    ext := entry->>'externalId';
    SELECT c.value INTO choice FROM jsonb_array_elements(p_choices) AS c(value)
    WHERE c.value->>'entity' = ent AND c.value->>'externalId' = ext LIMIT 1;
    local := NULL;

    IF choice IS NULL OR choice->>'action' = 'skip' THEN
      skipped := skipped + 1;
      CONTINUE;
    END IF;

    IF choice->>'action' = 'link' THEN
      IF ent = 'category' THEN
        SELECT id INTO local FROM public.categories
        WHERE org_id = p_org_id AND id = choice->>'localId' AND archived_at IS NULL;
      ELSE
        SELECT id INTO local FROM public.catalog_items
        WHERE org_id = p_org_id AND id = choice->>'localId' AND archived_at IS NULL
          AND catalog_items.kind = CASE ent WHEN 'service' THEN 'service' ELSE 'product' END;
      END IF;
      IF local IS NULL THEN
        RAISE EXCEPTION 'link target not found' USING ERRCODE = '22023';
      END IF;
      linked := linked + 1;
    ELSIF choice->>'action' = 'create' THEN
      IF ent = 'category' THEN
        IF categories_left IS NOT NULL AND categories_left <= 0 THEN
          over_quota := over_quota + 1;
          CONTINUE;
        END IF;
        categories_left := categories_left - 1;
        local := gen_random_uuid()::text;
        INSERT INTO public.categories (org_id, id, name, active, created_at, updated_at)
        VALUES (p_org_id, local, btrim(entry->>'name'), true, now(), now());
      ELSE
        IF items_left IS NOT NULL AND items_left <= 0 THEN
          over_quota := over_quota + 1;
          CONTINUE;
        END IF;
        items_left := items_left - 1;
        local := gen_random_uuid()::text;
        stock := coalesce((entry->'stockByBranch'->>p_branch_id)::numeric, 0);
        INSERT INTO public.catalog_items (org_id, id, kind, name, category_id, price_cents,
          price_visibility, active, duration_minutes, required_resources, sku, gtin14,
          unit_stock, unit_ids, public_visible, created_at, updated_at)
        VALUES (p_org_id, local, CASE ent WHEN 'service' THEN 'service' ELSE 'product' END,
          btrim(entry->>'name'), categories->>(entry->>'categoryExternalId'),
          (entry->>'priceCents')::bigint, 'visible', (entry->>'active')::boolean,
          CASE ent WHEN 'service' THEN (entry->>'durationMinutes')::bigint END,
          CASE ent WHEN 'service' THEN '[]'::jsonb END,
          CASE ent WHEN 'product' THEN nullif(btrim(entry->>'sku'), '') END,
          CASE ent WHEN 'product' THEN nullif(entry->>'gtin14', '') END,
          CASE WHEN ent = 'product' AND stock <> 0
            THEN jsonb_build_object(imp.home_unit_id, stock) ELSE '{}'::jsonb END,
          jsonb_build_array(imp.home_unit_id),
          (entry->>'publicVisible')::boolean, now(), now());
        INSERT INTO public.catalog_item_units (org_id, catalog_item_id, unit_id)
        VALUES (p_org_id, local, imp.home_unit_id);
      END IF;
      created := created + 1;
    ELSE
      RAISE EXCEPTION 'unknown action' USING ERRCODE = '22023';
    END IF;

    IF ent = 'category' THEN
      categories := categories || jsonb_build_object(ext, local);
    END IF;
    INSERT INTO public.import_links (org_id, source, entity, external_id, local_id, import_id)
    VALUES (p_org_id, imp.source, ent, ext, local, p_import_id)
    ON CONFLICT (org_id, source, entity, external_id)
      DO UPDATE SET local_id = EXCLUDED.local_id, import_id = EXCLUDED.import_id;
  END LOOP;

  UPDATE public.data_imports SET
    status = 'applied', plan = NULL, applied_at = now(),
    summary = summary || jsonb_build_object('applied', jsonb_build_object(
      'created', created, 'filled', 0, 'linked', linked, 'skipped', skipped,
      'overQuota', over_quota))
  WHERE org_id = p_org_id AND id = p_import_id;

  RETURN jsonb_build_object('created', created, 'linked', linked, 'skipped', skipped,
    'overQuota', over_quota);
END
$$;

CREATE OR REPLACE FUNCTION public.import_job_context(p_org_id text, p_import_id text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'token', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE id = d.token_secret_id),
    'quotaLeft', private.customer_quota_left(d.org_id),
    'existing', CASE WHEN d.entity = 'customers'
      THEN private.import_existing_customers(d.org_id) ELSE '[]'::jsonb END)
  FROM public.data_imports d
  WHERE d.org_id = p_org_id AND d.id = p_import_id AND d.status = 'reading'
$$;

REVOKE ALL ON FUNCTION private.catalog_quota_left(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.start_catalog_import(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_catalog_import(text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.apply_catalog_import(text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_catalog_import(text, text, text, jsonb) TO authenticated;
