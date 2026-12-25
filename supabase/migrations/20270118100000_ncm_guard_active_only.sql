-- NCM guard on sale, not on registration (#566): a product without NCM in an
-- org that invoices goods may be stored inactive (scanner, import, form) and
-- is activated once the NCM is filled or the product base learns it. The
-- emission guard (no invoice item without NCM) is unchanged.

CREATE FUNCTION private.catalog_item_needs_ncm(p_org_id text, p_gtin14 text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (EXISTS (SELECT 1 FROM public.unit_nfce_settings s WHERE s.org_id = p_org_id AND s.enabled)
      OR EXISTS (SELECT 1 FROM public.unit_nfe_settings s WHERE s.org_id = p_org_id AND s.enabled))
    AND NOT EXISTS (SELECT 1 FROM public.products p
      WHERE p_gtin14 IS NOT NULL AND p.gtin14 = p_gtin14 AND p.ncm IS NOT NULL)
$$;
REVOKE ALL ON FUNCTION private.catalog_item_needs_ncm(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.catalog_item_needs_ncm(text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.guard_catalog_item_ncm() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.kind = 'product' AND NEW.ncm IS NULL AND NEW.archived_at IS NULL AND NEW.active
    AND private.catalog_item_needs_ncm(NEW.org_id, NEW.gtin14) THEN
    RAISE EXCEPTION 'product_without_ncm' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER catalog_items_require_ncm ON public.catalog_items;
CREATE TRIGGER catalog_items_require_ncm
  BEFORE INSERT OR UPDATE OF ncm, gtin14, active, archived_at ON public.catalog_items
  FOR EACH ROW EXECUTE FUNCTION private.guard_catalog_item_ncm();

CREATE OR REPLACE FUNCTION public.apply_catalog_import(p_org_id text, p_import_id text, p_branch_id text, p_choices jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  pending_ncm int := 0;
  item_active boolean;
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
          AND catalog_items.unit_id = imp.home_unit_id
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
        item_active := (entry->>'active')::boolean;
        IF ent <> 'service' AND item_active
          AND private.catalog_item_needs_ncm(p_org_id, nullif(entry->>'gtin14', '')) THEN
          item_active := false;
          pending_ncm := pending_ncm + 1;
        END IF;
        stock := coalesce((entry->'stockByBranch'->>p_branch_id)::numeric, 0);
        INSERT INTO public.catalog_items (org_id, id, kind, name, category_id, price_cents,
          price_visibility, active, duration_minutes, required_resources, sku, gtin14,
          unit_stock, unit_id, public_visible, created_at, updated_at)
        VALUES (p_org_id, local, CASE ent WHEN 'service' THEN 'service' ELSE 'product' END,
          btrim(entry->>'name'), categories->>(entry->>'categoryExternalId'),
          (entry->>'priceCents')::bigint, 'visible', item_active,
          CASE ent WHEN 'service' THEN (entry->>'durationMinutes')::bigint END,
          CASE ent WHEN 'service' THEN '[]'::jsonb END,
          CASE ent WHEN 'product' THEN nullif(btrim(entry->>'sku'), '') END,
          CASE ent WHEN 'product' THEN nullif(entry->>'gtin14', '') END,
          CASE WHEN ent = 'product' AND stock <> 0
            THEN jsonb_build_object(imp.home_unit_id, stock) ELSE '{}'::jsonb END,
          imp.home_unit_id,
          (entry->>'publicVisible')::boolean, now(), now());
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
      'overQuota', over_quota, 'pendingNcm', pending_ncm))
  WHERE org_id = p_org_id AND id = p_import_id;

  RETURN jsonb_build_object('created', created, 'linked', linked, 'skipped', skipped,
    'overQuota', over_quota, 'pendingNcm', pending_ncm);
END
$function$;
