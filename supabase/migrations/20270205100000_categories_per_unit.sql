-- Categories per unit (#253): a category lists the units it is offered in
-- (unit_ids), and the Free limit on categories counts per unit. Every existing
-- category stays valid in all the units of its org, so nothing is copied nor
-- remapped: items, plan coverage and subscription snapshots keep their ids.

ALTER TABLE public.categories ADD COLUMN unit_ids jsonb NOT NULL DEFAULT '[]'::jsonb;

UPDATE public.categories c SET unit_ids = coalesce((
  SELECT jsonb_agg(u.id ORDER BY u.created_at, u.id) FROM public.units u WHERE u.org_id = c.org_id
), '[]'::jsonb);

ALTER TABLE public.categories ALTER COLUMN unit_ids DROP DEFAULT;

ALTER TABLE public.categories ADD CONSTRAINT categories_unit_ids_array
  CHECK (jsonb_typeof(unit_ids) = 'array');
ALTER TABLE public.categories ADD CONSTRAINT categories_unit_ids_nonempty
  CHECK (jsonb_array_length(unit_ids) > 0) NOT VALID;

CREATE INDEX categories_unit_ids_idx ON public.categories USING gin (unit_ids);

CREATE FUNCTION private.guard_category_units() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements_text(NEW.unit_ids) AS u(id)
    WHERE NOT EXISTS (SELECT 1 FROM public.units WHERE org_id = NEW.org_id AND id = u.id)
  ) THEN
    RAISE EXCEPTION 'category unit not found' USING ERRCODE = '23503';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER categories_units_guard AFTER INSERT OR UPDATE OF unit_ids ON public.categories
  FOR EACH ROW EXECUTE FUNCTION private.guard_category_units();

CREATE FUNCTION private.category_quota_used(p_org_id text, p_unit_id text) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*) FROM public.categories
  WHERE org_id = p_org_id AND archived_at IS NULL AND unit_ids ? p_unit_id
$$;

CREATE FUNCTION private.unit_runs_free(p_org_id text, p_unit_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT NOT private.unit_runs_paid(p_org_id, p_unit_id) OR private.unit_is_paused(p_org_id, p_unit_id)
$$;

CREATE FUNCTION private.category_quota_left(p_org_id text, p_unit_id text) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN NOT private.unit_runs_free(p_org_id, p_unit_id) THEN NULL
    ELSE greatest(0, private.free_limit('categories') - private.category_quota_used(p_org_id, p_unit_id))::integer END
$$;

CREATE OR REPLACE FUNCTION private.free_quota_used(p_org_id text, p_quota text) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE p_quota
    WHEN 'customers' THEN (SELECT count(*) FROM public.customers
      WHERE org_id = p_org_id AND archived_at IS NULL AND deactivated_at IS NULL)
    WHEN 'catalogItems' THEN (SELECT count(*) FROM public.catalog_items
      WHERE org_id = p_org_id AND archived_at IS NULL)
    WHEN 'categories' THEN (SELECT coalesce(max(private.category_quota_used(p_org_id, u.id)), 0)
      FROM public.units u WHERE u.org_id = p_org_id)
    WHEN 'plans' THEN (SELECT count(*) FROM public.subscription_plans
      WHERE org_id = p_org_id AND archived_at IS NULL)
    WHEN 'subscriptions' THEN (SELECT count(*) FROM public.subscriptions
      WHERE org_id = p_org_id AND status IN ('active', 'past_due'))
  END
$$;

-- Each unit runs on its own plan, so the limit applies in the Free units only.
-- A category counts in a unit when it enters that unit's counted set: created
-- there, restored from the archive, or offered in one more unit.
CREATE FUNCTION private.enforce_category_quota() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_unit text;
BEGIN
  IF NEW.archived_at IS NOT NULL OR NOT private.is_member(NEW.org_id) THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('free-quota:categories:' || NEW.org_id));
  FOR v_unit IN
    SELECT u.id FROM jsonb_array_elements_text(NEW.unit_ids) AS u(id)
    WHERE (TG_OP = 'INSERT' OR OLD.archived_at IS NOT NULL OR NOT OLD.unit_ids ? u.id)
      AND private.unit_runs_free(NEW.org_id, u.id)
  LOOP
    IF (SELECT count(*) FROM public.categories
        WHERE org_id = NEW.org_id AND id <> NEW.id AND archived_at IS NULL AND unit_ids ? v_unit)
      >= private.free_limit('categories') THEN
      RAISE EXCEPTION 'free quota reached: categories' USING ERRCODE = '54000';
    END IF;
  END LOOP;
  RETURN NEW;
END
$$;

DROP TRIGGER categories_free_quota_insert ON public.categories;
DROP TRIGGER categories_free_quota_restore ON public.categories;

CREATE TRIGGER categories_free_quota BEFORE INSERT OR UPDATE OF archived_at, unit_ids ON public.categories
  FOR EACH ROW EXECUTE FUNCTION private.enforce_category_quota();

REVOKE ALL ON FUNCTION private.guard_category_units() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.unit_runs_free(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.category_quota_used(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.category_quota_left(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.enforce_category_quota() FROM PUBLIC;

-- An imported category enters the unit the import runs in; linking to a
-- category of another unit offers it in this unit too, within the Free limit.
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
  categories_left := private.category_quota_left(p_org_id, imp.home_unit_id);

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
        IF local IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.categories
            WHERE org_id = p_org_id AND id = local AND unit_ids ? imp.home_unit_id) THEN
          IF categories_left IS NOT NULL AND categories_left <= 0 THEN
            over_quota := over_quota + 1;
            CONTINUE;
          END IF;
          categories_left := categories_left - 1;
          UPDATE public.categories SET unit_ids = unit_ids || jsonb_build_array(imp.home_unit_id),
            updated_at = now()
          WHERE org_id = p_org_id AND id = local;
        END IF;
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
        INSERT INTO public.categories (org_id, id, name, active, unit_ids, created_at, updated_at)
        VALUES (p_org_id, local, btrim(entry->>'name'), true, jsonb_build_array(imp.home_unit_id),
          now(), now());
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
