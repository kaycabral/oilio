-- Every catalog item and every subscription plan belongs to exactly one unit
-- (#159): units never share an item or a plan, in the screens or in the data.
-- The many-units model (unit_ids + catalog_item_units, unit_overrides,
-- unit_allowlist + plan_unit_allowlist) goes away.
--
-- Rows that were shared are split without losing anything: a live item or
-- plan offered in several units becomes one copy per unit, with that unit's
-- price and duration, and every record of a unit (appointments, orders,
-- professionals, plans, subscriptions, imports) is pointed at the copy of its
-- unit. An archived row is not copied: it stays in its first unit. A plan
-- that was open to every unit is copied to each active unit. The Free quota
-- triggers are paused while copying: an org that ends up over a limit is
-- asked to upgrade by the app, as with any other overage.

ALTER TABLE public.catalog_items DISABLE TRIGGER catalog_items_free_quota_insert;
ALTER TABLE public.subscription_plans DISABLE TRIGGER subscription_plans_free_quota_insert;

ALTER TABLE public.catalog_items ADD COLUMN unit_id text;
ALTER TABLE public.subscription_plans ADD COLUMN unit_id text;

CREATE TEMP TABLE item_copies (org_id text, source_id text, unit_id text, copy_id text) ON COMMIT DROP;
CREATE TEMP TABLE plan_copies (org_id text, source_id text, unit_id text, copy_id text) ON COMMIT DROP;

UPDATE public.catalog_items SET unit_id = unit_ids ->> 0;

INSERT INTO item_copies (org_id, source_id, unit_id, copy_id)
SELECT ci.org_id, ci.id, u.id, gen_random_uuid()::text
FROM public.catalog_items ci
CROSS JOIN LATERAL jsonb_array_elements_text(ci.unit_ids) WITH ORDINALITY AS u(id, position)
WHERE ci.archived_at IS NULL AND u.position > 1;

INSERT INTO public.catalog_items
SELECT (jsonb_populate_record(ci, jsonb_build_object(
  'id', c.copy_id,
  'unit_id', c.unit_id,
  'price_cents', coalesce((ci.unit_overrides -> c.unit_id ->> 'priceCents')::bigint, ci.price_cents),
  'duration_minutes', coalesce((ci.unit_overrides -> c.unit_id ->> 'durationMinutes')::bigint, ci.duration_minutes),
  'commission', CASE WHEN ci.unit_overrides -> c.unit_id ? 'commission'
    THEN ci.unit_overrides -> c.unit_id -> 'commission' ELSE ci.commission END,
  'unit_stock', CASE WHEN ci.unit_stock ? c.unit_id
    THEN jsonb_build_object(c.unit_id, ci.unit_stock -> c.unit_id) ELSE '{}'::jsonb END,
  'created_at', now(), 'updated_at', now()))).*
FROM item_copies c JOIN public.catalog_items ci ON ci.org_id = c.org_id AND ci.id = c.source_id;

UPDATE public.catalog_items ci SET
  price_cents = coalesce((ci.unit_overrides -> ci.unit_id ->> 'priceCents')::bigint, ci.price_cents),
  duration_minutes = coalesce((ci.unit_overrides -> ci.unit_id ->> 'durationMinutes')::bigint, ci.duration_minutes),
  commission = CASE WHEN ci.unit_overrides -> ci.unit_id ? 'commission'
    THEN ci.unit_overrides -> ci.unit_id -> 'commission' ELSE ci.commission END,
  unit_stock = CASE WHEN ci.unit_stock ? ci.unit_id
    THEN jsonb_build_object(ci.unit_id, ci.unit_stock -> ci.unit_id) ELSE '{}'::jsonb END
WHERE NOT EXISTS (SELECT 1 FROM item_copies c WHERE c.org_id = ci.org_id AND c.copy_id = ci.id);

UPDATE public.appointments a SET service_id = c.copy_id
FROM item_copies c WHERE a.org_id = c.org_id AND a.service_id = c.source_id AND a.unit_id = c.unit_id;

UPDATE public.orders o SET items = (
  SELECT jsonb_agg(CASE WHEN c.copy_id IS NULL THEN i.item ELSE jsonb_set(i.item, '{refId}', to_jsonb(c.copy_id)) END
                   ORDER BY i.position)
  FROM jsonb_array_elements(o.items) WITH ORDINALITY AS i(item, position)
  LEFT JOIN item_copies c ON c.org_id = o.org_id AND c.unit_id = o.unit_id AND c.source_id = i.item ->> 'refId')
WHERE EXISTS (SELECT 1 FROM item_copies c, jsonb_array_elements(o.items) i
              WHERE c.org_id = o.org_id AND c.unit_id = o.unit_id AND c.source_id = i ->> 'refId');

INSERT INTO public.member_operation_services (org_id, member_operation_id, service_id)
SELECT DISTINCT s.org_id, s.member_operation_id, c.copy_id
FROM public.member_operation_services s
JOIN public.member_operations mo ON mo.org_id = s.org_id AND mo.id = s.member_operation_id
JOIN item_copies c ON c.org_id = s.org_id AND c.source_id = s.service_id AND mo.unit_ids ? c.unit_id
ON CONFLICT DO NOTHING;

DELETE FROM public.member_operation_services s
USING public.member_operations mo, public.catalog_items ci
WHERE mo.org_id = s.org_id AND mo.id = s.member_operation_id
  AND ci.org_id = s.org_id AND ci.id = s.service_id AND NOT mo.unit_ids ? ci.unit_id
  AND EXISTS (SELECT 1 FROM item_copies c WHERE c.org_id = s.org_id AND c.source_id = s.service_id);

UPDATE public.member_operations mo SET catalog_service_ids = (
  SELECT coalesce(jsonb_agg(DISTINCT s.service_id ORDER BY s.service_id), '[]'::jsonb)
  FROM public.member_operation_services s
  WHERE s.org_id = mo.org_id AND s.member_operation_id = mo.id)
WHERE EXISTS (SELECT 1 FROM item_copies c WHERE c.org_id = mo.org_id AND mo.catalog_service_ids ? c.source_id);

UPDATE public.import_links l SET local_id = c.copy_id
FROM public.data_imports i, item_copies c
WHERE i.org_id = l.org_id AND i.id = l.import_id AND l.entity <> 'category'
  AND c.org_id = l.org_id AND c.source_id = l.local_id AND c.unit_id = i.home_unit_id;

UPDATE public.subscription_plans p SET unit_id = CASE
  WHEN jsonb_typeof(p.unit_allowlist) = 'array' AND jsonb_array_length(p.unit_allowlist) > 0
    THEN p.unit_allowlist ->> 0
  ELSE (SELECT u.id FROM public.units u WHERE u.org_id = p.org_id
        ORDER BY u.archived_at IS NOT NULL, u.created_at, u.id LIMIT 1) END;

INSERT INTO plan_copies (org_id, source_id, unit_id, copy_id)
SELECT p.org_id, p.id, u.id, gen_random_uuid()::text
FROM public.subscription_plans p
JOIN public.units u ON u.org_id = p.org_id AND u.id <> p.unit_id
WHERE p.archived_at IS NULL AND (
  (jsonb_typeof(p.unit_allowlist) = 'array' AND jsonb_array_length(p.unit_allowlist) > 0
   AND p.unit_allowlist ? u.id)
  OR ((p.unit_allowlist IS NULL OR jsonb_typeof(p.unit_allowlist) <> 'array'
       OR jsonb_array_length(p.unit_allowlist) = 0) AND u.archived_at IS NULL));

INSERT INTO public.subscription_plans
SELECT (jsonb_populate_record(p, jsonb_build_object(
  'id', c.copy_id, 'unit_id', c.unit_id, 'created_at', now(), 'updated_at', now()))).*
FROM plan_copies c JOIN public.subscription_plans p ON p.org_id = c.org_id AND p.id = c.source_id;

INSERT INTO public.plan_included_items (org_id, plan_id, item_id)
SELECT pi.org_id, c.copy_id, pi.item_id
FROM plan_copies c JOIN public.plan_included_items pi ON pi.org_id = c.org_id AND pi.plan_id = c.source_id;
INSERT INTO public.plan_included_categories
SELECT (jsonb_populate_record(pc, jsonb_build_object('plan_id', c.copy_id))).*
FROM plan_copies c JOIN public.plan_included_categories pc ON pc.org_id = c.org_id AND pc.plan_id = c.source_id;

UPDATE public.plan_included_items pi SET item_id = c.copy_id
FROM public.subscription_plans p, item_copies c
WHERE p.org_id = pi.org_id AND p.id = pi.plan_id
  AND c.org_id = pi.org_id AND c.source_id = pi.item_id AND c.unit_id = p.unit_id;

UPDATE public.subscription_plans p SET included_item_ids = (
  SELECT coalesce(jsonb_agg(pi.item_id ORDER BY pi.item_id), '[]'::jsonb)
  FROM public.plan_included_items pi WHERE pi.org_id = p.org_id AND pi.plan_id = p.id)
WHERE EXISTS (SELECT 1 FROM plan_copies c WHERE c.org_id = p.org_id AND c.copy_id = p.id)
   OR EXISTS (SELECT 1 FROM item_copies c WHERE c.org_id = p.org_id AND p.included_item_ids ? c.source_id);

UPDATE public.subscriptions s SET plan = jsonb_set(s.plan, '{planId}', to_jsonb(c.copy_id))
FROM plan_copies c
WHERE c.org_id = s.org_id AND c.source_id = s.plan ->> 'planId' AND c.unit_id = s.unit_id;

UPDATE public.subscriptions s SET plan = jsonb_set(s.plan, '{includedItemIds}', (
  SELECT coalesce(jsonb_agg(coalesce(c.copy_id, i.id) ORDER BY i.position), '[]'::jsonb)
  FROM jsonb_array_elements_text(s.plan -> 'includedItemIds') WITH ORDINALITY AS i(id, position)
  LEFT JOIN item_copies c ON c.org_id = s.org_id AND c.unit_id = s.unit_id AND c.source_id = i.id))
WHERE jsonb_typeof(s.plan -> 'includedItemIds') = 'array'
  AND EXISTS (SELECT 1 FROM item_copies c WHERE c.org_id = s.org_id AND c.unit_id = s.unit_id
              AND s.plan -> 'includedItemIds' ? c.source_id);

UPDATE public.subscriptions s SET plan = s.plan - 'unitAllowlist' WHERE s.plan ? 'unitAllowlist';

ALTER TABLE public.catalog_items ENABLE TRIGGER catalog_items_free_quota_insert;
ALTER TABLE public.subscription_plans ENABLE TRIGGER subscription_plans_free_quota_insert;

DROP TABLE public.catalog_item_units;
DROP TABLE public.plan_unit_allowlist;
ALTER TABLE public.catalog_items DROP CONSTRAINT catalog_items_unit_ids_nonempty;
ALTER TABLE public.catalog_items DROP COLUMN unit_ids, DROP COLUMN unit_overrides;
ALTER TABLE public.subscription_plans DROP COLUMN unit_allowlist;

ALTER TABLE public.catalog_items
  ALTER COLUMN unit_id SET NOT NULL,
  ADD CONSTRAINT catalog_items_unit_fk FOREIGN KEY (org_id, unit_id)
    REFERENCES public.units (org_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT catalog_items_unit_stock_own_unit
    CHECK (unit_stock = '{}'::jsonb OR (unit_stock ? unit_id AND unit_stock - unit_id = '{}'::jsonb));
ALTER TABLE public.subscription_plans
  ALTER COLUMN unit_id SET NOT NULL,
  ADD CONSTRAINT subscription_plans_unit_fk FOREIGN KEY (org_id, unit_id)
    REFERENCES public.units (org_id, id) ON DELETE RESTRICT;
CREATE INDEX catalog_items_unit ON public.catalog_items (org_id, unit_id);
CREATE INDEX subscription_plans_unit ON public.subscription_plans (org_id, unit_id);

GRANT SELECT (unit_id) ON public.catalog_items TO anon;

CREATE FUNCTION private.keep_unit() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.unit_id IS DISTINCT FROM OLD.unit_id THEN
    RAISE EXCEPTION 'unit_id cannot change' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER catalog_items_keep_unit BEFORE UPDATE OF unit_id ON public.catalog_items
  FOR EACH ROW EXECUTE FUNCTION private.keep_unit();
CREATE TRIGGER subscription_plans_keep_unit BEFORE UPDATE OF unit_id ON public.subscription_plans
  FOR EACH ROW EXECUTE FUNCTION private.keep_unit();
CREATE OR REPLACE FUNCTION public.public_unit_services(p_org_id text, p_unit_id text)
 RETURNS TABLE(id text, name text, category_id text, category_name text, price_cents bigint, duration_minutes bigint, required_resources text[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT ci.id, ci.name, ci.category_id,
         (SELECT c.name FROM public.categories c
          WHERE c.org_id = ci.org_id AND c.id = ci.category_id AND c.archived_at IS NULL),
         CASE WHEN ci.price_visibility = 'on_request' THEN NULL
              ELSE ci.price_cents END,
         ci.duration_minutes,
         coalesce(ARRAY(SELECT jsonb_array_elements_text(
                    CASE WHEN jsonb_typeof(ci.required_resources) = 'array' THEN ci.required_resources ELSE '[]'::jsonb END)),
                  '{}')
  FROM public.catalog_items ci
  WHERE private.is_public_unit(p_org_id, p_unit_id)
    AND ci.org_id = p_org_id AND ci.kind = 'service'
    AND ci.active AND ci.public_visible AND ci.archived_at IS NULL
    AND ci.unit_id = p_unit_id
  ORDER BY ci.name
$function$;

CREATE OR REPLACE FUNCTION public.self_book_appointment(p_org_id text, p_unit_id text, p_service_id text, p_member_operation_id text, p_appointment_id text, p_start_at timestamp with time zone, p_attribution jsonb DEFAULT NULL::jsonb)
 RETURNS TABLE(customer_id text, customer_created boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  caller text := private.current_uid();
  unit_row public.units;
  item public.catalog_items;
  pro public.member_operations;
  duration bigint;
  policy jsonb;
  notice jsonb;
  cust text;
  created boolean := false;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO unit_row FROM public.units u
  WHERE u.org_id = p_org_id AND u.id = p_unit_id AND u.public_visible IS TRUE AND u.archived_at IS NULL
    AND NOT private.unit_is_paused(p_org_id, p_unit_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unit not bookable' USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('self-booking:' || p_org_id || ':' || p_unit_id));
  IF private.self_booking_quota_reached(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'self_booking_quota_reached' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO item FROM public.catalog_items ci
  WHERE ci.org_id = p_org_id AND ci.id = p_service_id AND ci.kind = 'service'
    AND ci.active AND ci.public_visible AND ci.archived_at IS NULL AND ci.unit_id = p_unit_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'service not bookable' USING ERRCODE = 'P0002';
  END IF;

  SELECT mo.* INTO pro FROM public.member_operations mo
  JOIN public.users u ON u.uid = mo.user_id
  WHERE mo.org_id = p_org_id AND mo.id = p_member_operation_id
    AND mo.unit_ids ? p_unit_id AND mo.catalog_service_ids ? p_service_id
    AND u.anonymized_at IS NULL AND char_length(btrim(coalesce(u.mobile, ''))) > 0;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'professional not bookable' USING ERRCODE = 'P0002';
  END IF;

  duration := item.duration_minutes;

  notice := CASE WHEN unit_row.agenda ->> 'mode' = 'appointment'
                 THEN unit_row.agenda -> 'cancellationPolicy' -> 'minNoticeMinutes' END;
  policy := jsonb_build_object(
    'enabled', CASE WHEN unit_row.agenda ->> 'mode' = 'appointment'
                         AND jsonb_typeof(unit_row.agenda -> 'cancellationPolicy' -> 'enabled') = 'boolean'
                    THEN (unit_row.agenda -> 'cancellationPolicy' ->> 'enabled')::boolean ELSE false END,
    'minNoticeMinutes', CASE WHEN jsonb_typeof(notice) = 'number'
                                  AND (notice #>> '{}')::numeric = trunc((notice #>> '{}')::numeric)
                                  AND (notice #>> '{}')::numeric BETWEEN 0 AND 10080
                             THEN notice ELSE '120'::jsonb END);

  PERFORM pg_advisory_xact_lock(hashtext('customer:' || p_org_id || ':' || caller));
  SELECT c.id INTO cust FROM public.customers c
  WHERE c.org_id = p_org_id AND c.user_id = caller LIMIT 1;
  IF cust IS NULL THEN
    cust := gen_random_uuid()::text;
    created := true;
    INSERT INTO public.customers (org_id, id, user_id, acquisition, created_at, updated_at)
    VALUES (p_org_id, cust, caller, p_attribution, now(), now());
    INSERT INTO public.org_links (user_id, org_id, linked_at) VALUES (caller, p_org_id, now())
    ON CONFLICT DO NOTHING;
  END IF;

  INSERT INTO public.appointments (
    org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id,
    customer_user_id, member_operator_user_id, start_at, end_at, status,
    service_price_cents_snapshot, service_duration_minutes_snapshot,
    commission_snapshot, cancellation_policy_snapshot, tracking, attribution,
    channel, created_at, updated_at)
  VALUES (
    p_org_id, p_appointment_id, p_unit_id, pro.member_id, pro.id, cust, item.id,
    caller, pro.user_id, p_start_at, p_start_at + make_interval(mins => duration::int), 'scheduled',
    item.price_cents, duration,
    nullif(item.commission, 'null'::jsonb),
    policy, '{}'::jsonb, p_attribution, 'self_booking',
    now(),
    now());

  RETURN QUERY SELECT cust, created;
END
$function$;

CREATE OR REPLACE FUNCTION public.accept_invite(p_org_id text, p_invite_id text, p_token text)
 RETURNS TABLE(outcome text, role text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  caller text := private.current_uid();
  inv public.invites;
  joined public.memberships;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO inv FROM public.invites i
  WHERE i.org_id = p_org_id AND i.id = p_invite_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::text;
    RETURN;
  END IF;
  IF inv.token_hash <> encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') THEN
    RETURN QUERY SELECT 'invalid_token'::text, NULL::text;
    RETURN;
  END IF;
  IF inv.status <> 'pending' THEN
    RETURN QUERY SELECT 'used'::text, NULL::text;
    RETURN;
  END IF;
  IF inv.expires_at < now() THEN
    UPDATE public.invites SET status = 'expired', updated_at = now()
    WHERE org_id = p_org_id AND id = p_invite_id;
    RETURN QUERY SELECT 'expired'::text, NULL::text;
    RETURN;
  END IF;

  INSERT INTO public.memberships AS m (org_id, id, user_id, role, role_id, status, access_unit_ids, invited_by, joined_at, permissions, updated_at)
  VALUES (p_org_id, p_org_id || '_' || caller, caller, inv.role, coalesce(inv.role_id, inv.role), 'active',
          CASE WHEN inv.unit_id IS NULL THEN NULL ELSE jsonb_build_array(inv.unit_id) END,
          inv.invited_by, now(), private.default_permissions(inv.role), now())
  ON CONFLICT (org_id, id) DO UPDATE
    SET role = excluded.role, role_id = excluded.role_id, status = 'active',
        access_unit_ids = excluded.access_unit_ids,
        invited_by = excluded.invited_by, joined_at = excluded.joined_at,
        permissions = excluded.permissions, updated_at = excluded.updated_at
    WHERE m.status <> 'active';

  SELECT * INTO joined FROM public.memberships m WHERE m.org_id = p_org_id AND m.id = p_org_id || '_' || caller;

  IF coalesce((joined.permissions ->> 'canHaveAgenda')::boolean, false) AND NOT EXISTS (
    SELECT 1 FROM public.member_operations mo WHERE mo.org_id = p_org_id AND mo.user_id = caller
  ) THEN
    INSERT INTO public.member_operations (org_id, id, user_id, member_id, default_commission, unit_ids, catalog_service_ids, tax_identity, created_at, updated_at)
    VALUES (p_org_id, gen_random_uuid()::text, caller, p_org_id || '_' || caller, NULL,
            CASE WHEN inv.unit_id IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(inv.unit_id) END,
            CASE WHEN inv.unit_id IS NULL THEN '[]'::jsonb ELSE coalesce((
              SELECT jsonb_agg(ci.id ORDER BY ci.id) FROM public.catalog_items ci
              WHERE ci.org_id = p_org_id AND ci.kind = 'service' AND ci.active
                AND ci.archived_at IS NULL AND ci.unit_id = inv.unit_id), '[]'::jsonb) END,
            NULL, now(), now());
  END IF;

  UPDATE public.invites SET status = 'accepted', accepted_by_uid = caller, accepted_at = now(), updated_at = now()
  WHERE org_id = p_org_id AND id = p_invite_id;

  UPDATE public.users u SET mobile = inv.mobile, updated_at = now()
  WHERE u.uid = caller AND u.mobile IS NULL AND inv.mobile IS NOT NULL;
  UPDATE public.users u SET display_name = btrim(inv.invitee_name), updated_at = now()
  WHERE u.uid = caller AND inv.invitee_name IS NOT NULL
    AND char_length(btrim(coalesce(u.display_name, ''))) = 0;
  UPDATE public.users u SET completion_completed = true, updated_at = now()
  WHERE u.uid = caller AND NOT u.completion_completed AND u.anonymized_at IS NULL;

  UPDATE public.users SET current_org_id = p_org_id, updated_at = now() WHERE uid = caller;
  RETURN QUERY SELECT 'accepted'::text, joined.role;
END
$function$;

CREATE OR REPLACE FUNCTION public.set_member_units(p_org_id text, p_membership_id text, p_unit_ids jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  target public.memberships;
  acting jsonb;
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO target FROM public.memberships WHERE org_id = p_org_id AND id = p_membership_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'membership_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF target.user_id = private.owner_uid(p_org_id) THEN
    RAISE EXCEPTION 'owner_has_every_unit' USING ERRCODE = 'P0001';
  END IF;
  IF p_unit_ids IS NOT NULL AND (jsonb_typeof(p_unit_ids) <> 'array' OR jsonb_array_length(p_unit_ids) = 0
      OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(p_unit_ids) u(id)
                 WHERE NOT EXISTS (SELECT 1 FROM public.units x WHERE x.org_id = p_org_id AND x.id = u.id))) THEN
    RAISE EXCEPTION 'invalid_units' USING ERRCODE = '22023';
  END IF;
  IF p_unit_ids IS NULL AND target.access_unit_ids IS NOT NULL
      AND (private.membership(p_org_id)).access_unit_ids IS NOT NULL THEN
    RAISE EXCEPTION 'forbidden_unit' USING ERRCODE = '42501';
  END IF;
  IF target.access_unit_ids IS NOT NULL AND EXISTS (
      SELECT 1 FROM jsonb_array_elements_text(coalesce(p_unit_ids, '[]'::jsonb)) u(id)
      WHERE NOT target.access_unit_ids ? u.id AND NOT private.can_access_unit(p_org_id, u.id)) THEN
    RAISE EXCEPTION 'forbidden_unit' USING ERRCODE = '42501';
  END IF;

  UPDATE public.memberships SET access_unit_ids = p_unit_ids, updated_at = now()
  WHERE org_id = p_org_id AND id = p_membership_id;

  IF private.role_kind(target.permissions) = 'member_operator' THEN
    acting := coalesce(p_unit_ids, (SELECT coalesce(jsonb_agg(x.id ORDER BY x.id), '[]'::jsonb)
                                    FROM public.units x WHERE x.org_id = p_org_id));
    UPDATE public.member_operations mo
    SET unit_ids = acting,
        catalog_service_ids = coalesce((
          SELECT jsonb_agg(s.id ORDER BY s.id)
          FROM jsonb_array_elements_text(mo.catalog_service_ids) s(id)
          JOIN public.catalog_items ci ON ci.org_id = p_org_id AND ci.id = s.id
          WHERE acting ? ci.unit_id), '[]'::jsonb),
        updated_at = now()
    WHERE mo.org_id = p_org_id AND mo.member_id = p_membership_id;
  END IF;
END
$function$;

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
        stock := coalesce((entry->'stockByBranch'->>p_branch_id)::numeric, 0);
        INSERT INTO public.catalog_items (org_id, id, kind, name, category_id, price_cents,
          price_visibility, active, duration_minutes, required_resources, sku, gtin14,
          unit_stock, unit_id, public_visible, created_at, updated_at)
        VALUES (p_org_id, local, CASE ent WHEN 'service' THEN 'service' ELSE 'product' END,
          btrim(entry->>'name'), categories->>(entry->>'categoryExternalId'),
          (entry->>'priceCents')::bigint, 'visible', (entry->>'active')::boolean,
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
      'overQuota', over_quota))
  WHERE org_id = p_org_id AND id = p_import_id;

  RETURN jsonb_build_object('created', created, 'linked', linked, 'skipped', skipped,
    'overQuota', over_quota);
END
$function$;
