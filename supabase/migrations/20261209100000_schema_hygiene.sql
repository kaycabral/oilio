-- Schema hygiene (#206): real date types, plural table names and the missing user/org foreign keys.

ALTER TABLE public.appointments
  ALTER COLUMN created_at TYPE timestamptz USING created_at::timestamptz,
  ALTER COLUMN updated_at TYPE timestamptz USING updated_at::timestamptz;

ALTER TABLE public.users
  ALTER COLUMN birth_date TYPE date USING nullif(btrim(birth_date), '')::date;

ALTER TABLE public.product RENAME TO products;
ALTER TABLE public.products RENAME CONSTRAINT product_pkey TO products_pkey;
ALTER TABLE public.products RENAME CONSTRAINT product_gtin14_is_14_digits TO products_gtin14_is_14_digits;
ALTER TABLE public.products RENAME CONSTRAINT product_name_not_blank TO products_name_not_blank;
ALTER INDEX public.product_name_trgm_idx RENAME TO products_name_trgm_idx;
ALTER POLICY "product: signed-in read" ON public.products RENAME TO "products: signed-in read";
ALTER POLICY "product: signed-in contribute" ON public.products RENAME TO "products: signed-in contribute";
ALTER POLICY "product: signed-in update" ON public.products RENAME TO "products: signed-in update";

ALTER TABLE public.memberships
  ADD CONSTRAINT memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users (uid);
ALTER TABLE public.member_operations
  ADD CONSTRAINT member_operations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users (uid);
ALTER TABLE public.customers
  ADD CONSTRAINT customers_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users (uid);
ALTER TABLE public.appointments
  ADD CONSTRAINT appointments_customer_user_id_fkey FOREIGN KEY (customer_user_id) REFERENCES public.users (uid),
  ADD CONSTRAINT appointments_member_operator_user_id_fkey FOREIGN KEY (member_operator_user_id) REFERENCES public.users (uid);
ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_customer_user_id_fkey FOREIGN KEY (customer_user_id) REFERENCES public.users (uid);
ALTER TABLE public.commissions
  ADD CONSTRAINT commissions_attributed_user_id_fkey FOREIGN KEY (attributed_user_id) REFERENCES public.users (uid);
ALTER TABLE public.org_links
  ADD CONSTRAINT org_links_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users (uid),
  ADD CONSTRAINT org_links_org_id_fkey FOREIGN KEY (org_id) REFERENCES public.orgs (org_id) ON DELETE CASCADE;
ALTER TABLE public.orgs
  ADD CONSTRAINT orgs_owner_user_id_fkey FOREIGN KEY (owner_user_id) REFERENCES public.users (uid);
ALTER TABLE public.users
  ADD CONSTRAINT users_current_org_id_fkey FOREIGN KEY (current_org_id) REFERENCES public.orgs (org_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS memberships_user_id_idx ON public.memberships (user_id);
CREATE INDEX IF NOT EXISTS member_operations_user_id_idx ON public.member_operations (user_id);
CREATE INDEX IF NOT EXISTS customers_user_id_idx ON public.customers (user_id);
CREATE INDEX IF NOT EXISTS appointments_customer_user_id_idx ON public.appointments (customer_user_id);
CREATE INDEX IF NOT EXISTS subscriptions_customer_user_id_idx ON public.subscriptions (customer_user_id);

DROP FUNCTION public.search_products(text, integer);
CREATE OR REPLACE FUNCTION public.search_products(p_query text, p_limit integer)
 RETURNS SETOF public.products
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT p.*
  FROM public.products p
  WHERE extensions.similarity(p.name, p_query) >= 0.2
  ORDER BY extensions.similarity(p.name, p_query) DESC, p.name
  LIMIT greatest(p_limit, 0)
$function$
;
GRANT EXECUTE ON FUNCTION public.search_products(text, integer) TO authenticated;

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
  override jsonb;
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
  WHERE u.org_id = p_org_id AND u.id = p_unit_id AND u.public_visible IS TRUE AND u.archived_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unit not bookable' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO item FROM public.catalog_items ci
  WHERE ci.org_id = p_org_id AND ci.id = p_service_id AND ci.kind = 'service'
    AND ci.active AND ci.public_visible AND ci.archived_at IS NULL AND ci.unit_ids ? p_unit_id;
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

  override := coalesce(item.unit_overrides -> p_unit_id, '{}'::jsonb);
  duration := coalesce((override ->> 'durationMinutes')::bigint, item.duration_minutes);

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
    created_at, updated_at)
  VALUES (
    p_org_id, p_appointment_id, p_unit_id, pro.member_id, pro.id, cust, item.id,
    caller, pro.user_id, p_start_at, p_start_at + make_interval(mins => duration::int), 'scheduled',
    coalesce((override ->> 'priceCents')::bigint, item.price_cents), duration,
    nullif(CASE WHEN override ? 'commission' THEN override -> 'commission' ELSE item.commission END, 'null'::jsonb),
    policy, '{}'::jsonb, p_attribution,
    now(),
    now());

  RETURN QUERY SELECT cust, created;
END
$function$
;

CREATE OR REPLACE FUNCTION public.update_customer(p_org_id text, p_customer_id text, p_name text, p_mobile text, p_birth_date text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  target text;
  target_claimed timestamptz;
BEGIN
  IF NOT private.can(p_org_id, 'canManageCustomers') THEN
    RAISE EXCEPTION 'canManageCustomers required' USING ERRCODE = '42501';
  END IF;

  SELECT c.user_id, u.claimed_at INTO target, target_claimed
  FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  WHERE c.org_id = p_org_id AND c.id = p_customer_id AND c.deactivated_at IS NULL;
  IF target IS NULL THEN
    RAISE EXCEPTION 'customer not found' USING ERRCODE = 'P0002';
  END IF;
  IF target_claimed IS NOT NULL THEN
    RAISE EXCEPTION 'customer manages their own profile' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('customer-mobile:' || p_org_id || ':' || coalesce(p_mobile, '')));
  IF p_mobile IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.customers c JOIN public.users u ON u.uid = c.user_id
    WHERE c.org_id = p_org_id AND c.deactivated_at IS NULL AND u.mobile = p_mobile AND c.user_id <> target
  ) THEN
    RAISE EXCEPTION 'duplicate key value violates unique constraint "customers_org_mobile_unique"'
      USING ERRCODE = '23505';
  END IF;

  UPDATE public.users
  SET display_name = btrim(p_name), mobile = p_mobile, birth_date = nullif(btrim(p_birth_date), '')::date, updated_at = now()
  WHERE uid = target;
END
$function$
;

CREATE OR REPLACE FUNCTION public.issue_customer_invite(p_org_id text, p_unit_id text, p_mobile text, p_token_hash text, p_name text DEFAULT NULL::text, p_birth_date text DEFAULT NULL::text)
 RETURNS TABLE(customer_id text, has_account boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  found_customer text;
  found_claimed timestamptz;
  new_user text;
BEGIN
  IF NOT private.can(p_org_id, 'canManageCustomers') THEN
    RAISE EXCEPTION 'canManageCustomers required' USING ERRCODE = '42501';
  END IF;
  IF NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'unit not accessible' USING ERRCODE = '42501';
  END IF;
  IF p_mobile IS NULL OR p_token_hash IS NULL OR char_length(p_token_hash) <> 64 THEN
    RAISE EXCEPTION 'mobile and token required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('customer-mobile:' || p_org_id || ':' || p_mobile));

  SELECT c.id, u.claimed_at INTO found_customer, found_claimed
  FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  WHERE c.org_id = p_org_id AND c.deactivated_at IS NULL AND u.mobile = p_mobile
  ORDER BY u.claimed_at NULLS LAST, c.created_at
  LIMIT 1;

  IF found_customer IS NOT NULL THEN
    UPDATE public.customers c
    SET home_unit_id = coalesce(c.home_unit_id, p_unit_id),
        claim_token_hash = p_token_hash,
        claim_expires_at = now() + interval '7 days',
        updated_at = now()
    WHERE c.org_id = p_org_id AND c.id = found_customer;
    RETURN QUERY SELECT found_customer, found_claimed IS NOT NULL;
    RETURN;
  END IF;

  new_user := gen_random_uuid()::text;
  found_customer := gen_random_uuid()::text;

  INSERT INTO public.users (uid, email, display_name, email_verified, mobile, birth_date, completion_completed, created_at, updated_at)
  VALUES (new_user, NULL, nullif(btrim(p_name), ''), false, p_mobile, nullif(btrim(p_birth_date), '')::date, false, now(), now());

  INSERT INTO public.customers (org_id, id, user_id, home_unit_id, claim_token_hash, claim_expires_at, created_at, updated_at)
  VALUES (p_org_id, found_customer, new_user, p_unit_id, p_token_hash, now() + interval '7 days', now(), now());

  INSERT INTO public.org_links (user_id, org_id, linked_at) VALUES (new_user, p_org_id, now())
  ON CONFLICT DO NOTHING;

  RETURN QUERY SELECT found_customer, false;
END
$function$
;

CREATE OR REPLACE FUNCTION public.register_customer(p_org_id text, p_name text, p_mobile text, p_email text DEFAULT NULL::text, p_birth_date text DEFAULT NULL::text, p_acquisition jsonb DEFAULT NULL::jsonb)
 RETURNS TABLE(customer_id text, user_id text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  new_user text := gen_random_uuid()::text;
  new_customer text := gen_random_uuid()::text;
BEGIN
  IF NOT private.can(p_org_id, 'canManageCustomers') THEN
    RAISE EXCEPTION 'canManageCustomers required' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('customer-mobile:' || p_org_id || ':' || coalesce(p_mobile, '')));
  IF p_mobile IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.customers c JOIN public.users u ON u.uid = c.user_id
    WHERE c.org_id = p_org_id AND c.deactivated_at IS NULL AND u.mobile = p_mobile
  ) THEN
    RAISE EXCEPTION 'duplicate key value violates unique constraint "customers_org_mobile_unique"'
      USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.users (uid, email, display_name, email_verified, mobile, birth_date, completion_completed, created_at, updated_at)
  VALUES (new_user, p_email, btrim(p_name), false, p_mobile, nullif(btrim(p_birth_date), '')::date, false, now(), now());

  INSERT INTO public.customers (org_id, id, user_id, acquisition, created_at, updated_at)
  VALUES (p_org_id, new_customer, new_user, p_acquisition, now(), now());

  INSERT INTO public.org_links (user_id, org_id, linked_at) VALUES (new_user, p_org_id, now())
  ON CONFLICT DO NOTHING;

  RETURN QUERY SELECT new_customer, new_user;
END
$function$
;

DROP FUNCTION private.iso_now();
