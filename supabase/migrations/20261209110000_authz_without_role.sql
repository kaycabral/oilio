-- Authorization stops reading memberships.role (#206): ownership comes from orgs.owner_user_id and
-- every other decision from the permissions. memberships.role becomes a purely derived label.

CREATE FUNCTION private.owner_uid(org text) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
  SELECT o.owner_user_id FROM public.orgs o WHERE o.org_id = org
$$;
REVOKE ALL ON FUNCTION private.owner_uid(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.owner_uid(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_owner(org text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT coalesce(private.is_member(org) AND private.owner_uid(org) = private.current_uid(), false)
$function$;

CREATE OR REPLACE FUNCTION private.can(org text, permission text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT private.is_owner(org)
    OR coalesce(((private.membership(org)).permissions ->> permission)::boolean, false)
$function$;

DROP FUNCTION private.is_manager(text);

CREATE OR REPLACE FUNCTION private.memberships_sync_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  r public.org_roles;
BEGIN
  IF NEW.user_id = private.owner_uid(NEW.org_id) THEN
    NEW.role := 'owner';
    NEW.role_id := NULL;
    RETURN NEW;
  END IF;
  IF NEW.role = 'owner' THEN
    RAISE EXCEPTION 'owner_role_reserved' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role
     AND NEW.role_id IS NOT DISTINCT FROM OLD.role_id THEN
    NEW.role_id := NEW.role;
  END IF;
  IF NEW.role_id IS NULL THEN
    NEW.role_id := NEW.role;
  END IF;
  SELECT * INTO r FROM public.org_roles WHERE org_id = NEW.org_id AND id = NEW.role_id;
  IF FOUND THEN
    NEW.permissions := r.permissions;
    NEW.role := private.role_kind(r.permissions);
  END IF;
  RETURN NEW;
END
$function$;

ALTER POLICY "memberships: managed by operators admins" ON public.memberships
  WITH CHECK (private.can(org_id, 'canManageOperators')
    AND (user_id IS DISTINCT FROM private.owner_uid(org_id) OR private.is_owner(org_id)));
ALTER POLICY "memberships: updated by operators admins" ON public.memberships
  USING (private.can(org_id, 'canManageOperators') AND user_id <> private.current_uid()
    AND (user_id IS DISTINCT FROM private.owner_uid(org_id) OR private.is_owner(org_id)))
  WITH CHECK (private.can(org_id, 'canManageOperators')
    AND (user_id IS DISTINCT FROM private.owner_uid(org_id) OR private.is_owner(org_id)));
ALTER POLICY "memberships: removed by operators admins" ON public.memberships
  USING (private.can(org_id, 'canManageOperators') AND user_id <> private.current_uid()
    AND user_id IS DISTINCT FROM private.owner_uid(org_id));

CREATE OR REPLACE FUNCTION public.assign_member_role(p_org_id text, p_membership_id text, p_role_id text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  target public.memberships;
BEGIN
  PERFORM private.assert_can_manage_roles(p_org_id);
  SELECT * INTO target FROM public.memberships WHERE org_id = p_org_id AND id = p_membership_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'membership_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF target.user_id = private.owner_uid(p_org_id) THEN
    RAISE EXCEPTION 'cannot_change_owner' USING ERRCODE = 'P0001';
  END IF;
  IF target.user_id = private.current_uid() THEN
    RAISE EXCEPTION 'cannot_change_own_role' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.org_roles r WHERE r.org_id = p_org_id AND r.id = p_role_id) THEN
    RAISE EXCEPTION 'role_not_found' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.memberships SET role_id = p_role_id, updated_at = now()
  WHERE org_id = p_org_id AND id = p_membership_id
  RETURNING * INTO target;
  PERFORM private.ensure_member_operation(p_org_id, target);
  RETURN target.role;
END
$function$
;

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
          WHERE EXISTS (SELECT 1 FROM jsonb_array_elements_text(ci.unit_ids) cu(id) WHERE acting ? cu.id)), '[]'::jsonb),
        updated_at = now()
    WHERE mo.org_id = p_org_id AND mo.member_id = p_membership_id;
  END IF;
END
$function$
;

CREATE OR REPLACE FUNCTION public.close_order(p_org_id text, p_order_id text, p_accrue_commissions boolean, p_member_names jsonb DEFAULT '{}'::jsonb, p_payment_method text DEFAULT NULL::text, p_subscription_id text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid text := private.current_uid();
  v_member public.memberships;
  v_order public.orders;
  v_sub public.subscriptions;
  v_front_desk boolean;
  v_has_sale boolean;
  v_covered numeric;
  v_subtotal bigint;
  v_total bigint;
  v_payment text;
  v_remaining numeric;
  v_now timestamptz := now();
  v_commissions integer := 0;
BEGIN
  v_member := private.membership(p_org_id);
  IF v_member.org_id IS NULL THEN
    RAISE EXCEPTION 'not_a_member' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order FROM public.orders
  WHERE org_id = p_org_id AND id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_order.status <> 'open' THEN
    RAISE EXCEPTION 'order_not_open' USING ERRCODE = 'P0001';
  END IF;
  IF NOT private.can_access_unit(p_org_id, v_order.unit_id) THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF NOT private.can(p_org_id, 'canCharge') THEN
    RAISE EXCEPTION 'charge_not_allowed' USING ERRCODE = '42501';
  END IF;

  v_front_desk := private.is_owner(p_org_id) OR private.role_kind(v_member.permissions) = 'manager'
    OR coalesce((v_member.permissions ->> 'canManageCustomers')::boolean, false);
  IF NOT v_front_desk AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_order.items) AS i(item)
    WHERE i.item ->> 'attributedUserId' IS DISTINCT FROM v_uid
  ) THEN
    RAISE EXCEPTION 'order_not_owned' USING ERRCODE = '42501';
  END IF;

  SELECT
    coalesce(bool_or(private.order_item_is_sale(i.item)), false),
    coalesce(sum((i.item ->> 'quantity')::numeric) FILTER (WHERE NOT private.order_item_is_sale(i.item)), 0),
    coalesce(round(sum((i.item ->> 'quantity')::numeric * (i.item ->> 'unitPriceCents')::numeric)
      FILTER (WHERE private.order_item_is_sale(i.item))), 0)::bigint
  INTO v_has_sale, v_covered, v_subtotal
  FROM jsonb_array_elements(v_order.items) AS i(item);

  IF NOT v_has_sale AND v_covered = 0 THEN
    RAISE EXCEPTION 'order_without_items' USING ERRCODE = 'P0001';
  END IF;
  IF v_has_sale AND p_payment_method IS NULL THEN
    RAISE EXCEPTION 'payment_method_required' USING ERRCODE = 'P0001';
  END IF;
  v_payment := CASE WHEN v_has_sale THEN p_payment_method END;
  v_total := greatest(0, v_subtotal - v_order.discount_cents);

  IF p_subscription_id IS NOT NULL AND v_covered > 0 THEN
    SELECT * INTO v_sub FROM public.subscriptions
    WHERE org_id = p_org_id AND id = p_subscription_id
      AND customer_id = v_order.customer_id AND status = 'active'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'subscription_not_active' USING ERRCODE = 'P0001';
    END IF;
    IF v_sub.plan -> 'usageLimit' ->> 'kind' = 'count' THEN
      v_remaining := (v_sub.plan -> 'usageLimit' ->> 'quantity')::numeric
        - coalesce((v_sub.current_period ->> 'consumed')::numeric, 0);
      IF v_remaining < v_covered THEN
        RAISE EXCEPTION 'subscription_balance_insufficient' USING ERRCODE = 'P0001';
      END IF;
    END IF;
    UPDATE public.subscriptions
    SET current_period = jsonb_set(current_period, '{consumed}',
          to_jsonb(coalesce((current_period ->> 'consumed')::numeric, 0) + v_covered)),
        updated_at = v_now
    WHERE org_id = p_org_id AND id = v_sub.id;
  END IF;

  UPDATE public.catalog_items c
  SET stock = greatest(0, c.stock - d.quantity), updated_at = v_now
  FROM (
    SELECT i.item ->> 'refId' AS ref_id, round(sum((i.item ->> 'quantity')::numeric))::bigint AS quantity
    FROM jsonb_array_elements(v_order.items) AS i(item)
    WHERE i.item ->> 'kind' = 'product'
    GROUP BY 1
  ) d
  WHERE c.org_id = p_org_id AND c.id = d.ref_id AND c.kind = 'product';

  IF p_accrue_commissions AND v_payment IS NOT NULL
     AND coalesce((SELECT b.tier FROM public.org_billing b WHERE b.org_id = p_org_id), 'free')
         IN ('pro', 'max') THEN
    INSERT INTO public.commissions (
      org_id, id, order_id, order_item_id, attributed_user_id, attributed_member_name,
      item_kind, item_name, item_total_cents, commission_kind, commission_value,
      amount_cents, liquidation_status, created_at)
    SELECT p_org_id, gen_random_uuid()::text, p_order_id, a.item_id, a.attributed_user_id,
      coalesce(p_member_names ->> a.attributed_user_id, ''),
      a.kind, a.name, a.item_total, a.rule_kind, a.rule_value, a.amount, 'pendente', v_now
    FROM (
      SELECT
        i.item ->> 'id' AS item_id,
        i.item ->> 'attributedUserId' AS attributed_user_id,
        i.item ->> 'kind' AS kind,
        i.item ->> 'name' AS name,
        t.item_total,
        i.item -> 'commission' ->> 'kind' AS rule_kind,
        (i.item -> 'commission' ->> 'value')::bigint AS rule_value,
        CASE WHEN i.item -> 'commission' ->> 'kind' = 'percentage'
          THEN round(t.item_total * (i.item -> 'commission' ->> 'value')::numeric / 100)::bigint
          ELSE (i.item -> 'commission' ->> 'value')::bigint
        END AS amount,
        i.ord
      FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ord)
      CROSS JOIN LATERAL (
        SELECT round((i.item ->> 'quantity')::numeric * (i.item ->> 'unitPriceCents')::numeric)::bigint AS item_total
      ) t
      WHERE private.order_item_is_sale(i.item)
        AND jsonb_typeof(i.item -> 'commission') = 'object'
    ) a
    WHERE a.amount > 0
    ORDER BY a.ord;
    GET DIAGNOSTICS v_commissions = ROW_COUNT;
  END IF;

  IF v_payment IS NOT NULL AND v_total > 0 THEN
    INSERT INTO public.cash_movements (
      org_id, id, unit_id, kind, direction, amount_cents, payment_method, order_id,
      expense_category_id, description, recorded_by_uid, created_at)
    VALUES (p_org_id, gen_random_uuid()::text, v_order.unit_id, 'sale', 'in', v_total,
      v_payment, p_order_id, NULL, NULL, v_uid, v_now);
  END IF;

  IF v_order.appointment_id IS NOT NULL THEN
    UPDATE public.appointments
    SET status = 'completed', updated_at = now()
    WHERE org_id = p_org_id AND id = v_order.appointment_id;
  END IF;

  UPDATE public.orders
  SET status = 'closed', closed_at = v_now, subtotal_cents = v_subtotal, total_cents = v_total,
      payment_method = v_payment, updated_at = v_now
  WHERE org_id = p_org_id AND id = p_order_id;

  RETURN v_commissions;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.create_org(p_name text, p_slug text, p_vertical text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  caller text := private.current_uid();
  new_org text := gen_random_uuid()::text;
  candidate text;
  attempt int;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('onboarding:' || caller));

  IF EXISTS (
    SELECT 1 FROM public.memberships m
    JOIN public.orgs o ON o.org_id = m.org_id AND o.owner_user_id = m.user_id
    WHERE m.user_id = caller AND m.status = 'active'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.memberships m
    JOIN public.org_billing b ON b.org_id = m.org_id
    JOIN public.orgs o ON o.org_id = m.org_id AND o.owner_user_id = m.user_id
    WHERE m.user_id = caller AND m.status = 'active' AND b.tier <> 'free'
  ) THEN
    RAISE EXCEPTION 'second_org_requires_paid_plan' USING ERRCODE = 'P0001';
  END IF;

  FOR attempt IN 1..20 LOOP
    candidate := CASE WHEN attempt = 1 THEN p_slug ELSE p_slug || '-' || attempt END;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.orgs o WHERE o.slug = candidate);
    candidate := NULL;
  END LOOP;
  IF candidate IS NULL THEN
    RAISE EXCEPTION 'slug_unavailable' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at)
  VALUES (new_org, new_org, btrim(p_name), candidate, p_vertical, caller,
          '{"logoUrl":null,"bannerUrl":null,"description":null}'::jsonb, now(), now());

  INSERT INTO public.memberships (org_id, id, user_id, role, status, invited_by, joined_at, permissions, updated_at)
  VALUES (new_org, new_org || '_' || caller, caller, 'owner', 'active', NULL, now(),
          private.default_permissions('owner'), now());

  UPDATE public.users SET current_org_id = new_org, updated_at = now() WHERE uid = caller;
  RETURN new_org;
END
$function$
;

CREATE OR REPLACE FUNCTION private.ensure_member_operation(org text, mem memberships)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF mem.user_id = private.owner_uid(org) OR mem.status <> 'active'
     OR NOT coalesce((mem.permissions ->> 'canHaveAgenda')::boolean, false) THEN
    RETURN;
  END IF;
  INSERT INTO public.member_operations (org_id, id, user_id, member_id, default_commission, unit_ids, catalog_service_ids, tax_identity, created_at, updated_at)
  SELECT org, gen_random_uuid()::text, mem.user_id, mem.id, NULL, '[]'::jsonb, '[]'::jsonb, NULL, now(), now()
  WHERE NOT EXISTS (
    SELECT 1 FROM public.member_operations mo WHERE mo.org_id = org AND mo.user_id = mem.user_id);
END
$function$
;
