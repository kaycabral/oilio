-- Unit access for every member.
-- memberships.access_unit_ids lists the units a member may work in; NULL means
-- every unit, current and future. Owners always have every unit. For a
-- professional it is also where they act (member_operations.unit_ids), kept in
-- step by set_member_units. Replaces the single-unit rls_unit_scope lock,
-- which only finance RPCs honoured: the unit tables now enforce it in RLS.
-- Every invite is for one unit; widening happens later on member edit.

ALTER TABLE public.memberships ADD COLUMN access_unit_ids jsonb;
ALTER TABLE public.memberships ADD CONSTRAINT memberships_access_unit_ids_shape CHECK (
  access_unit_ids IS NULL
  OR (jsonb_typeof(access_unit_ids) = 'array' AND jsonb_array_length(access_unit_ids) > 0));
ALTER TABLE public.memberships ADD CONSTRAINT memberships_owner_all_units CHECK (
  role <> 'owner' OR access_unit_ids IS NULL);

UPDATE public.memberships SET access_unit_ids = jsonb_build_array(rls_unit_scope)
WHERE rls_unit_scope IS NOT NULL AND role <> 'owner';
UPDATE public.memberships m SET access_unit_ids = mo.unit_ids
FROM public.member_operations mo
WHERE mo.org_id = m.org_id AND mo.member_id = m.id AND m.role = 'member_operator'
  AND jsonb_array_length(mo.unit_ids) > 0;

CREATE FUNCTION private.can_access_unit(org text, unit text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce(m.org_id IS NOT NULL
    AND (unit IS NULL OR m.access_unit_ids IS NULL OR m.access_unit_ids ? unit), false)
  FROM (SELECT (private.membership(org)).*) m
$$;

ALTER POLICY "agenda_blocks: members read" ON public.agenda_blocks USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "agenda_blocks: write" ON public.agenda_blocks WITH CHECK (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "agenda_blocks: update" ON public.agenda_blocks USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id)) WITH CHECK (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "agenda_blocks: delete" ON public.agenda_blocks USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));

ALTER POLICY "appointments: members read" ON public.appointments USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "appointments: write" ON public.appointments WITH CHECK (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "appointments: update" ON public.appointments USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id)) WITH CHECK (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "appointments: delete" ON public.appointments USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));

ALTER POLICY "cash_movements: members read" ON public.cash_movements USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "cash_movements: write" ON public.cash_movements WITH CHECK (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "cash_movements: update" ON public.cash_movements USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id)) WITH CHECK (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "cash_movements: delete" ON public.cash_movements USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));

ALTER POLICY "orders: members read" ON public.orders USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "orders: write" ON public.orders WITH CHECK (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "orders: update" ON public.orders USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id)) WITH CHECK (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "orders: delete" ON public.orders USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));

ALTER POLICY "fixed_costs: members read" ON public.fixed_costs USING (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "fixed_costs: write" ON public.fixed_costs WITH CHECK (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "fixed_costs: update" ON public.fixed_costs USING (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id)) WITH CHECK (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "fixed_costs: delete" ON public.fixed_costs USING (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id));

ALTER POLICY "fixed_cost_overrides: members read" ON public.fixed_cost_overrides USING (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "fixed_cost_overrides: write" ON public.fixed_cost_overrides WITH CHECK (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "fixed_cost_overrides: update" ON public.fixed_cost_overrides USING (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id)) WITH CHECK (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "fixed_cost_overrides: delete" ON public.fixed_cost_overrides USING (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id));

ALTER POLICY "goals: members read" ON public.goals USING (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "goals: write" ON public.goals WITH CHECK (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "goals: update" ON public.goals USING (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id)) WITH CHECK (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id));
ALTER POLICY "goals: delete" ON public.goals USING (private.can(org_id, 'canViewFinancials') AND private.can_access_unit(org_id, unit_id));

CREATE OR REPLACE FUNCTION public.create_org(p_name text, p_slug text, p_vertical text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
    WHERE m.user_id = caller AND m.role = 'owner' AND m.status = 'active'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.memberships m
    JOIN public.org_billing b ON b.org_id = m.org_id
    WHERE m.user_id = caller AND m.role = 'owner' AND m.status = 'active' AND b.tier <> 'free'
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
$$;

CREATE OR REPLACE FUNCTION public.accept_invite(p_org_id text, p_invite_id text, p_token text)
RETURNS TABLE (outcome text, role text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  caller text := private.current_uid();
  inv public.invites;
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

  INSERT INTO public.memberships AS m (org_id, id, user_id, role, status, access_unit_ids, invited_by, joined_at, permissions, updated_at)
  VALUES (p_org_id, p_org_id || '_' || caller, caller, inv.role, 'active',
          CASE WHEN inv.unit_id IS NULL THEN NULL ELSE jsonb_build_array(inv.unit_id) END,
          inv.invited_by, now(), private.default_permissions(inv.role), now())
  ON CONFLICT (org_id, id) DO UPDATE
    SET role = excluded.role, status = 'active', access_unit_ids = excluded.access_unit_ids,
        invited_by = excluded.invited_by, joined_at = excluded.joined_at,
        permissions = excluded.permissions, updated_at = excluded.updated_at
    WHERE m.status <> 'active';

  IF inv.role = 'member_operator' AND NOT EXISTS (
    SELECT 1 FROM public.member_operations mo WHERE mo.org_id = p_org_id AND mo.user_id = caller
  ) THEN
    INSERT INTO public.member_operations (org_id, id, user_id, member_id, default_commission, unit_ids, catalog_service_ids, tax_identity, created_at, updated_at)
    VALUES (p_org_id, gen_random_uuid()::text, caller, p_org_id || '_' || caller, NULL,
            CASE WHEN inv.unit_id IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(inv.unit_id) END,
            CASE WHEN inv.unit_id IS NULL THEN '[]'::jsonb ELSE coalesce((
              SELECT jsonb_agg(ci.id ORDER BY ci.id) FROM public.catalog_items ci
              WHERE ci.org_id = p_org_id AND ci.kind = 'service' AND ci.active
                AND ci.archived_at IS NULL AND ci.unit_ids ? inv.unit_id), '[]'::jsonb) END,
            NULL, now(), now());
  END IF;

  UPDATE public.invites SET status = 'accepted', accepted_by_uid = caller, accepted_at = now(), updated_at = now()
  WHERE org_id = p_org_id AND id = p_invite_id;

  UPDATE public.users u SET mobile = inv.mobile, updated_at = now()
  WHERE u.uid = caller AND u.mobile IS NULL AND inv.mobile IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.users o
      WHERE o.mobile = inv.mobile AND o.claimed_at IS NOT NULL AND o.uid <> caller
    );
  UPDATE public.users u SET display_name = btrim(inv.invitee_name), updated_at = now()
  WHERE u.uid = caller AND inv.invitee_name IS NOT NULL
    AND char_length(btrim(coalesce(u.display_name, ''))) = 0;
  UPDATE public.users u SET completion_completed = true, updated_at = now()
  WHERE u.uid = caller AND NOT u.completion_completed AND u.anonymized_at IS NULL;

  UPDATE public.users SET current_org_id = p_org_id, updated_at = now() WHERE uid = caller;
  RETURN QUERY SELECT 'accepted'::text, inv.role;
END
$$;

CREATE OR REPLACE FUNCTION public.close_order(
  p_org_id text,
  p_order_id text,
  p_accrue_commissions boolean,
  p_member_names jsonb DEFAULT '{}'::jsonb,
  p_payment_method text DEFAULT NULL,
  p_subscription_id text DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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

  v_front_desk := v_member.role IN ('owner', 'manager')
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
         IN ('pro', 'advanced') THEN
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
    SET status = 'completed', updated_at = private.iso_now()
    WHERE org_id = p_org_id AND id = v_order.appointment_id;
  END IF;

  UPDATE public.orders
  SET status = 'closed', closed_at = v_now, subtotal_cents = v_subtotal, total_cents = v_total,
      payment_method = v_payment, updated_at = v_now
  WHERE org_id = p_org_id AND id = p_order_id;

  RETURN v_commissions;
END;
$$;

CREATE OR REPLACE FUNCTION public.undo_close_order(p_org_id text, p_order_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := private.current_uid();
  v_member public.memberships;
  v_order public.orders;
  v_sale public.cash_movements;
  v_covered numeric;
  v_now timestamptz := now();
BEGIN
  v_member := private.membership(p_org_id);
  IF v_member.org_id IS NULL OR v_member.role NOT IN ('owner', 'manager') THEN
    RAISE EXCEPTION 'not_a_manager' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order FROM public.orders
  WHERE org_id = p_org_id AND id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v_order.status <> 'closed' THEN
    RAISE EXCEPTION 'order_not_closed' USING ERRCODE = 'P0001';
  END IF;
  IF NOT private.can_access_unit(p_org_id, v_order.unit_id) THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF v_order.closed_at IS NULL OR v_now - v_order.closed_at > interval '5 minutes' THEN
    RAISE EXCEPTION 'undo_window_expired' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.commissions
    WHERE org_id = p_org_id AND order_id = p_order_id AND liquidation_status = 'pago'
  ) THEN
    RAISE EXCEPTION 'commission_already_paid' USING ERRCODE = 'P0001';
  END IF;

  SELECT coalesce(sum((i.item ->> 'quantity')::numeric) FILTER (WHERE NOT private.order_item_is_sale(i.item)), 0)
  INTO v_covered
  FROM jsonb_array_elements(v_order.items) AS i(item);

  IF v_covered > 0 AND v_order.customer_id IS NOT NULL THEN
    UPDATE public.subscriptions
    SET current_period = jsonb_set(current_period, '{consumed}',
          to_jsonb(coalesce((current_period ->> 'consumed')::numeric, 0) - v_covered)),
        updated_at = v_now
    WHERE id = (
      SELECT s.id FROM public.subscriptions s
      WHERE s.org_id = p_org_id AND s.customer_id = v_order.customer_id AND s.status = 'active'
      ORDER BY s.created_at, s.id LIMIT 1
    ) AND org_id = p_org_id;
  END IF;

  UPDATE public.catalog_items c
  SET stock = c.stock + d.quantity, updated_at = v_now
  FROM (
    SELECT i.item ->> 'refId' AS ref_id, round(sum((i.item ->> 'quantity')::numeric))::bigint AS quantity
    FROM jsonb_array_elements(v_order.items) AS i(item)
    WHERE i.item ->> 'kind' = 'product'
    GROUP BY 1
  ) d
  WHERE c.org_id = p_org_id AND c.id = d.ref_id AND c.kind = 'product';

  SELECT * INTO v_sale FROM public.cash_movements
  WHERE org_id = p_org_id AND order_id = p_order_id AND kind = 'sale'
  ORDER BY created_at DESC, id DESC LIMIT 1;
  IF FOUND THEN
    INSERT INTO public.cash_movements (
      org_id, id, unit_id, kind, direction, amount_cents, payment_method, order_id,
      expense_category_id, description, recorded_by_uid, created_at)
    VALUES (p_org_id, gen_random_uuid()::text, v_sale.unit_id, 'sale_reversal', 'out',
      v_sale.amount_cents, v_sale.payment_method, p_order_id, NULL,
      'Estorno — fechamento desfeito', v_uid, v_now);
  END IF;

  DELETE FROM public.commissions WHERE org_id = p_org_id AND order_id = p_order_id;

  IF v_order.appointment_id IS NOT NULL THEN
    UPDATE public.appointments
    SET status = 'scheduled', updated_at = private.iso_now()
    WHERE org_id = p_org_id AND id = v_order.appointment_id;
  END IF;

  UPDATE public.orders
  SET status = 'open', closed_at = NULL, payment_method = NULL, updated_at = v_now
  WHERE org_id = p_org_id AND id = p_order_id;
END;
$$;

-- Sets the units a member works in (NULL = every unit). A caller can only
-- add units they can access themselves (units the member already has are
-- kept even if the caller cannot see them); for a professional this is also
-- where they act, and services outside the new units are dropped.
CREATE FUNCTION public.set_member_units(p_org_id text, p_membership_id text, p_unit_ids jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
  IF target.role = 'owner' THEN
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

  IF target.role = 'member_operator' THEN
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
$$;
REVOKE ALL ON FUNCTION public.set_member_units(text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_units(text, text, jsonb) TO authenticated;

ALTER TABLE public.memberships DROP COLUMN rls_unit_scope;
