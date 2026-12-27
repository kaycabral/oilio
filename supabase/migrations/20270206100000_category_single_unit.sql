-- Every category belongs to exactly one unit (#253), like catalog items and
-- subscription plans (#159): the unit_ids list from 20270205100000 goes away.
--
-- A category is kept in every unit that uses it: the units it was offered in,
-- the units of the catalog items that point to it and the units of the plans
-- that include it. The first of those units keeps the row; each other unit
-- gets a copy (archived ones included, so a restore works per unit). Items,
-- plan coverage and import links point to the copy of their unit. A
-- subscription snapshot keeps the old id and gains every copy, so what a plan
-- already sold covers does not change. A category no unit uses, in an org
-- without units, is dropped. The Free quota trigger is paused while copying.

ALTER TABLE public.categories DISABLE TRIGGER categories_free_quota;
DROP TRIGGER categories_units_guard ON public.categories;
DROP FUNCTION private.guard_category_units();

ALTER TABLE public.categories ADD COLUMN unit_id text;

CREATE TEMP TABLE category_units (org_id text, category_id text, unit_id text, rank bigint) ON COMMIT DROP;
CREATE TEMP TABLE category_copies (org_id text, source_id text, unit_id text, copy_id text) ON COMMIT DROP;

INSERT INTO category_units (org_id, category_id, unit_id, rank)
SELECT org_id, category_id, unit_id,
  row_number() OVER (PARTITION BY org_id, category_id ORDER BY min(position), min(created_at), unit_id)
FROM (
  SELECT c.org_id, c.id AS category_id, u.id AS unit_id, l.position, u.created_at
  FROM public.categories c
  CROSS JOIN LATERAL jsonb_array_elements_text(
    CASE WHEN jsonb_typeof(c.unit_ids) = 'array' THEN c.unit_ids ELSE '[]'::jsonb END
  ) WITH ORDINALITY AS l(id, position)
  JOIN public.units u ON u.org_id = c.org_id AND u.id = l.id
  UNION ALL
  SELECT ci.org_id, ci.category_id, u.id, NULL, u.created_at
  FROM public.catalog_items ci
  JOIN public.units u ON u.org_id = ci.org_id AND u.id = ci.unit_id
  WHERE ci.category_id IS NOT NULL
  UNION ALL
  SELECT pc.org_id, pc.category_id, u.id, NULL, u.created_at
  FROM public.plan_included_categories pc
  JOIN public.subscription_plans p ON p.org_id = pc.org_id AND p.id = pc.plan_id
  JOIN public.units u ON u.org_id = p.org_id AND u.id = p.unit_id
) used
GROUP BY org_id, category_id, unit_id;

INSERT INTO category_units (org_id, category_id, unit_id, rank)
SELECT c.org_id, c.id, (
  SELECT u.id FROM public.units u WHERE u.org_id = c.org_id
  ORDER BY u.archived_at IS NOT NULL, u.created_at, u.id LIMIT 1), 1
FROM public.categories c
WHERE NOT EXISTS (SELECT 1 FROM category_units cu WHERE cu.org_id = c.org_id AND cu.category_id = c.id);

DELETE FROM category_units WHERE unit_id IS NULL;

UPDATE public.categories c SET unit_id = cu.unit_id
FROM category_units cu
WHERE cu.org_id = c.org_id AND cu.category_id = c.id AND cu.rank = 1;

DELETE FROM public.categories WHERE unit_id IS NULL;

INSERT INTO category_copies (org_id, source_id, unit_id, copy_id)
SELECT org_id, category_id, unit_id, gen_random_uuid()::text
FROM category_units WHERE rank > 1;

INSERT INTO public.categories
SELECT (jsonb_populate_record(c, jsonb_build_object(
  'id', cc.copy_id, 'unit_id', cc.unit_id, 'created_at', now(), 'updated_at', now()))).*
FROM category_copies cc JOIN public.categories c ON c.org_id = cc.org_id AND c.id = cc.source_id;

UPDATE public.catalog_items ci SET category_id = cc.copy_id
FROM category_copies cc
WHERE cc.org_id = ci.org_id AND cc.source_id = ci.category_id AND cc.unit_id = ci.unit_id;

UPDATE public.plan_included_categories pc SET category_id = cc.copy_id
FROM public.subscription_plans p, category_copies cc
WHERE p.org_id = pc.org_id AND p.id = pc.plan_id
  AND cc.org_id = pc.org_id AND cc.source_id = pc.category_id AND cc.unit_id = p.unit_id;

UPDATE public.subscription_plans p SET included_category_ids = (
  SELECT coalesce(jsonb_agg(pc.category_id ORDER BY pc.category_id), '[]'::jsonb)
  FROM public.plan_included_categories pc WHERE pc.org_id = p.org_id AND pc.plan_id = p.id)
WHERE jsonb_typeof(p.included_category_ids) = 'array'
  AND EXISTS (SELECT 1 FROM category_copies cc WHERE cc.org_id = p.org_id
              AND p.included_category_ids ? cc.source_id);

UPDATE public.subscriptions s SET plan = jsonb_set(s.plan, '{includedCategoryIds}', (
  SELECT coalesce(jsonb_agg(x.id ORDER BY x.position, x.copy, x.id), '[]'::jsonb)
  FROM (
    SELECT i.id, i.position, false AS copy FROM jsonb_array_elements_text(s.plan -> 'includedCategoryIds')
      WITH ORDINALITY AS i(id, position)
    UNION ALL
    SELECT cc.copy_id, i.position, true FROM jsonb_array_elements_text(s.plan -> 'includedCategoryIds')
      WITH ORDINALITY AS i(id, position)
    JOIN category_copies cc ON cc.org_id = s.org_id AND cc.source_id = i.id
  ) x))
WHERE jsonb_typeof(s.plan -> 'includedCategoryIds') = 'array'
  AND EXISTS (SELECT 1 FROM category_copies cc WHERE cc.org_id = s.org_id
              AND s.plan -> 'includedCategoryIds' ? cc.source_id);

UPDATE public.import_links l SET local_id = cc.copy_id
FROM public.data_imports i, category_copies cc
WHERE i.org_id = l.org_id AND i.id = l.import_id AND l.entity = 'category'
  AND cc.org_id = l.org_id AND cc.source_id = l.local_id AND cc.unit_id = i.home_unit_id;

ALTER TABLE public.categories ENABLE TRIGGER categories_free_quota;

DROP TRIGGER categories_free_quota ON public.categories;
DROP INDEX public.categories_unit_ids_idx;
ALTER TABLE public.categories
  DROP CONSTRAINT categories_unit_ids_array,
  DROP CONSTRAINT categories_unit_ids_nonempty,
  DROP COLUMN unit_ids;

ALTER TABLE public.categories
  ALTER COLUMN unit_id SET NOT NULL,
  ADD CONSTRAINT categories_unit_fk FOREIGN KEY (org_id, unit_id)
    REFERENCES public.units (org_id, id) ON DELETE CASCADE,
  ADD CONSTRAINT categories_org_unit_id_key UNIQUE (org_id, unit_id, id);

ALTER TABLE public.catalog_items
  DROP CONSTRAINT catalog_items_category_id_fk,
  ADD CONSTRAINT catalog_items_category_id_fk FOREIGN KEY (org_id, unit_id, category_id)
    REFERENCES public.categories (org_id, unit_id, id) ON DELETE SET NULL (category_id);

CREATE TRIGGER categories_keep_unit BEFORE UPDATE OF unit_id ON public.categories
  FOR EACH ROW EXECUTE FUNCTION private.keep_unit();

CREATE FUNCTION private.guard_plan_category_unit() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.categories c
    JOIN public.subscription_plans p ON p.org_id = c.org_id AND p.unit_id = c.unit_id
    WHERE c.org_id = NEW.org_id AND c.id = NEW.category_id AND p.id = NEW.plan_id
  ) THEN
    RAISE EXCEPTION 'category not in the plan unit' USING ERRCODE = '23503';
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER plan_included_categories_unit_guard AFTER INSERT OR UPDATE ON public.plan_included_categories
  FOR EACH ROW EXECUTE FUNCTION private.guard_plan_category_unit();

CREATE OR REPLACE FUNCTION private.category_quota_used(p_org_id text, p_unit_id text) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*) FROM public.categories
  WHERE org_id = p_org_id AND unit_id = p_unit_id AND archived_at IS NULL
$$;

CREATE OR REPLACE FUNCTION private.enforce_category_quota() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.archived_at IS NOT NULL OR NOT private.is_member(NEW.org_id)
     OR (TG_OP = 'UPDATE' AND OLD.archived_at IS NULL)
     OR NOT private.unit_runs_free(NEW.org_id, NEW.unit_id) THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('free-quota:categories:' || NEW.org_id || ':' || NEW.unit_id));
  IF (SELECT count(*) FROM public.categories
      WHERE org_id = NEW.org_id AND unit_id = NEW.unit_id AND id <> NEW.id AND archived_at IS NULL)
    >= private.free_limit('categories') THEN
    RAISE EXCEPTION 'free quota reached: categories' USING ERRCODE = '54000';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER categories_free_quota BEFORE INSERT OR UPDATE OF archived_at ON public.categories
  FOR EACH ROW EXECUTE FUNCTION private.enforce_category_quota();

REVOKE ALL ON FUNCTION private.guard_plan_category_unit() FROM PUBLIC;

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
        WHERE org_id = p_org_id AND id = choice->>'localId' AND archived_at IS NULL
          AND categories.unit_id = imp.home_unit_id;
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
        INSERT INTO public.categories (org_id, id, name, active, unit_id, created_at, updated_at)
        VALUES (p_org_id, local, btrim(entry->>'name'), true, imp.home_unit_id, now(), now());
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
