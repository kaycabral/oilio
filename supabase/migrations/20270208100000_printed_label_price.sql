-- A scale label prints the price, not the weight: the printed price is the line
-- total (labelTotalCents on the order item) and the weight is derived from it.
-- One function answers what a line costs; close_order, the commission, the quote
-- and the invoices read it instead of repeating quantity x price.

CREATE FUNCTION private.order_item_total_cents(p_item jsonb)
RETURNS bigint
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT coalesce(
    (p_item ->> 'labelTotalCents')::bigint,
    round((p_item ->> 'quantity')::numeric * (p_item ->> 'unitPriceCents')::numeric)::bigint
  );
$$;
REVOKE ALL ON FUNCTION private.order_item_total_cents(jsonb) FROM PUBLIC;

-- Only a labelled line carries the field, so any other item reads as before.
CREATE FUNCTION private.order_item_label(p_item jsonb)
RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN p_item ? 'labelTotalCents'
    THEN jsonb_build_object('labelTotalCents', p_item -> 'labelTotalCents')
    ELSE '{}'::jsonb END;
$$;
REVOKE ALL ON FUNCTION private.order_item_label(jsonb) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.close_order(p_org_id text, p_order_id text, p_accrue_commissions boolean,
  p_member_names jsonb DEFAULT '{}'::jsonb, p_payment_method text DEFAULT NULL::text,
  p_subscription_id text DEFAULT NULL::text, p_payments jsonb DEFAULT NULL::jsonb,
  p_cash_received_cents bigint DEFAULT NULL::bigint, p_invoice_note text DEFAULT NULL::text)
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
  v_payments jsonb;
  v_paid bigint;
  v_cash bigint;
  v_note text := nullif(btrim(coalesce(p_invoice_note, '')), '');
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
    coalesce(sum(private.order_item_total_cents(i.item))
      FILTER (WHERE private.order_item_is_sale(i.item)), 0)::bigint
  INTO v_has_sale, v_covered, v_subtotal
  FROM jsonb_array_elements(v_order.items) AS i(item);

  IF NOT v_has_sale AND v_covered = 0 THEN
    RAISE EXCEPTION 'order_without_items' USING ERRCODE = 'P0001';
  END IF;
  IF v_has_sale AND p_payment_method IS NULL
     AND coalesce(jsonb_array_length(CASE WHEN jsonb_typeof(p_payments) = 'array' THEN p_payments END), 0) = 0 THEN
    RAISE EXCEPTION 'payment_method_required' USING ERRCODE = 'P0001';
  END IF;
  v_total := greatest(0, v_subtotal - v_order.discount_cents);

  IF v_has_sale THEN
    IF coalesce(jsonb_array_length(CASE WHEN jsonb_typeof(p_payments) = 'array' THEN p_payments END), 0) > 0 THEN
      IF jsonb_array_length(p_payments) > 10 OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_payments) AS p(payment)
        WHERE jsonb_typeof(p.payment) <> 'object'
          OR coalesce(p.payment ->> 'method', '') NOT IN ('cash', 'credit_card', 'debit_card', 'pix')
          OR jsonb_typeof(p.payment -> 'amountCents') <> 'number'
          OR (p.payment ->> 'amountCents')::numeric <= 0
          OR (p.payment ->> 'amountCents')::numeric <> trunc((p.payment ->> 'amountCents')::numeric)
      ) THEN
        RAISE EXCEPTION 'invalid_payments' USING ERRCODE = '22023';
      END IF;
      SELECT jsonb_agg(jsonb_build_object('method', g.method, 'amountCents', g.amount) ORDER BY g.first)
      INTO v_payments
      FROM (
        SELECT p.payment ->> 'method' AS method,
          sum((p.payment ->> 'amountCents')::bigint) AS amount, min(p.ord) AS first
        FROM jsonb_array_elements(p_payments) WITH ORDINALITY AS p(payment, ord)
        GROUP BY 1
      ) g;
    ELSE
      v_payments := jsonb_build_array(jsonb_build_object('method', p_payment_method, 'amountCents', v_total));
      IF p_payment_method NOT IN ('cash', 'credit_card', 'debit_card', 'pix') THEN
        RAISE EXCEPTION 'invalid_payments' USING ERRCODE = '22023';
      END IF;
    END IF;
    SELECT sum((p.payment ->> 'amountCents')::bigint) INTO v_paid
    FROM jsonb_array_elements(v_payments) AS p(payment);
    IF v_paid <> v_total AND NOT (v_total = 0 AND jsonb_array_length(v_payments) = 1) THEN
      RAISE EXCEPTION 'payments_do_not_match_total' USING ERRCODE = 'P0001';
    END IF;
    IF v_total = 0 THEN
      v_payments := jsonb_set(v_payments, '{0,amountCents}', '0'::jsonb);
    END IF;
    v_payment := v_payments -> 0 ->> 'method';
    SELECT sum((p.payment ->> 'amountCents')::bigint) INTO v_cash
    FROM jsonb_array_elements(v_payments) AS p(payment)
    WHERE p.payment ->> 'method' = 'cash';
    IF p_cash_received_cents IS NOT NULL AND (v_cash IS NULL OR p_cash_received_cents < v_cash) THEN
      RAISE EXCEPTION 'cash_received_too_low' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  IF length(v_note) > 500 THEN
    RAISE EXCEPTION 'invoice_note_too_long' USING ERRCODE = '22001';
  END IF;

  IF p_subscription_id IS NOT NULL AND v_covered > 0 THEN
    SELECT * INTO v_sub FROM public.subscriptions
    WHERE org_id = p_org_id AND id = p_subscription_id
      AND customer_id = v_order.customer_id AND status = 'active'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'subscription_not_active' USING ERRCODE = 'P0001';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_order.items) AS i(item)
      LEFT JOIN public.catalog_items c ON c.org_id = p_org_id AND c.id = i.item ->> 'refId'
      WHERE NOT private.order_item_is_sale(i.item)
        AND (c.id IS NULL OR NOT private.plan_covers_item(v_sub.plan, c.id, c.category_id))
    ) THEN
      RAISE EXCEPTION 'subscription_item_not_covered' USING ERRCODE = 'P0001';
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
  SET unit_stock = jsonb_set(c.unit_stock, ARRAY[v_order.unit_id],
        to_jsonb(coalesce((c.unit_stock ->> v_order.unit_id)::numeric, 0) - d.quantity)),
      updated_at = v_now
  FROM (
    SELECT i.item ->> 'refId' AS ref_id, sum((i.item ->> 'quantity')::numeric) AS quantity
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
        r.rule ->> 'kind' AS rule_kind,
        (r.rule ->> 'value')::bigint AS rule_value,
        CASE WHEN r.rule ->> 'kind' = 'percentage'
          THEN round(t.item_total * (r.rule ->> 'value')::numeric / 100)::bigint
          ELSE (r.rule ->> 'value')::bigint
        END AS amount,
        i.ord
      FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ord)
      CROSS JOIN LATERAL (
        SELECT private.order_item_total_cents(i.item) AS item_total
      ) t
      CROSS JOIN LATERAL (
        SELECT private.member_service_commission(p_org_id, i.item ->> 'attributedUserId', i.item) AS rule
      ) r
      WHERE private.order_item_is_sale(i.item)
        AND r.rule IS NOT NULL
        AND private.order_item_reaches_commission_min(i.item, t.item_total)
    ) a
    WHERE a.amount > 0
    ORDER BY a.ord;
    GET DIAGNOSTICS v_commissions = ROW_COUNT;
  END IF;

  IF v_payment IS NOT NULL AND v_total > 0 THEN
    INSERT INTO public.cash_movements (
      org_id, id, unit_id, kind, direction, amount_cents, payment_method, order_id,
      expense_category_id, description, recorded_by_uid, created_at)
    SELECT p_org_id, gen_random_uuid()::text, v_order.unit_id, 'sale', 'in',
      (p.payment ->> 'amountCents')::bigint, p.payment ->> 'method', p_order_id, NULL, NULL,
      v_uid, v_now
    FROM jsonb_array_elements(v_payments) WITH ORDINALITY AS p(payment, ord)
    ORDER BY p.ord;
  END IF;

  IF v_order.appointment_id IS NOT NULL THEN
    UPDATE public.appointments
    SET status = 'completed', updated_at = now()
    WHERE org_id = p_org_id AND id = v_order.appointment_id;
  END IF;

  UPDATE public.orders
  SET status = 'closed', closed_at = v_now, subtotal_cents = v_subtotal, total_cents = v_total,
      payment_method = v_payment, payments = v_payments,
      cash_received_cents = CASE WHEN v_cash IS NOT NULL THEN p_cash_received_cents END,
      invoice_note = v_note, updated_at = v_now,
      covered_subscription_id = CASE WHEN v_covered > 0 THEN v_sub.id END
  WHERE org_id = p_org_id AND id = p_order_id;

  RETURN v_commissions;
END;
$function$
;

CREATE OR REPLACE FUNCTION public.public_order_quote(p_token text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'storeName', g.name,
    'unitName', u.name,
    'city', u.address ->> 'city',
    'state', u.address ->> 'state',
    'number', o.number,
    'status', o.status,
    'createdAt', o.created_at,
    'sentAt', o.sent_at,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', i.item ->> 'name',
        'quantity', (i.item ->> 'quantity')::numeric,
        'measureUnit', coalesce(i.item ->> 'measureUnit', 'un'),
        'unitPriceCents', (i.item ->> 'unitPriceCents')::bigint,
        'labelTotalCents', i.item -> 'labelTotalCents'
      ) ORDER BY i.ord)
      FROM jsonb_array_elements(o.items) WITH ORDINALITY AS i(item, ord)
      WHERE private.order_item_is_sale(i.item)
    ), '[]'::jsonb),
    'discountCents', o.discount_cents,
    'discountPercent', o.discount_percent
  )
  FROM public.orders o
  JOIN public.orgs g ON g.org_id = o.org_id
  JOIN public.units u ON u.org_id = o.org_id AND u.id = o.unit_id
  WHERE p_token ~ '^[A-Za-z0-9_-]{22,}$'
    AND o.share_token = p_token
    AND o.status <> 'cancelled'
$$;

CREATE OR REPLACE FUNCTION public.nfce_reserve(p_org_id text, p_order_id text, p_buyer_tax_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_order public.orders;
  v_unit public.units;
  v_settings public.unit_nfce_settings;
  v_document public.fiscal_documents;
  v_buyer text := nullif(regexp_replace(coalesce(p_buyer_tax_id, ''), '\D', '', 'g'), '');
  v_items jsonb;
  v_buyer_name text;
BEGIN
  IF NOT private.can(p_org_id, 'canCharge') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order FROM public.orders
  WHERE org_id = p_org_id AND id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.can_access_unit(p_org_id, v_order.unit_id) THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF v_order.status <> 'closed' THEN
    RAISE EXCEPTION 'order_not_closed' USING ERRCODE = 'P0001';
  END IF;
  IF NOT private.unit_runs_paid(p_org_id, v_order.unit_id)
    OR private.unit_is_paused(p_org_id, v_order.unit_id) THEN
    RAISE EXCEPTION 'plan_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_settings FROM public.unit_nfce_settings
  WHERE org_id = p_org_id AND unit_id = v_order.unit_id FOR UPDATE;
  IF NOT FOUND OR NOT v_settings.enabled THEN
    RAISE EXCEPTION 'nfce_not_enabled' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_unit FROM public.units WHERE org_id = p_org_id AND id = v_order.unit_id;
  IF v_unit.fiscal_kind <> 'company' THEN
    RAISE EXCEPTION 'unit_not_company' USING ERRCODE = 'P0001';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'kind', i.item ->> 'kind',
      'refId', i.item ->> 'refId',
      'name', i.item ->> 'name',
      'quantity', (i.item ->> 'quantity')::numeric,
      'measureUnit', i.item ->> 'measureUnit',
      'unitPriceCents', (i.item ->> 'unitPriceCents')::bigint,
      'sku', ci.sku,
      'code', ci.code,
      'gtin14', ci.gtin14,
      'ncm', coalesce(ci.ncm, p.ncm),
      'cest', coalesce(ci.cest, p.cest),
      'catalogFiscal', jsonb_build_object('ncm', ci.ncm, 'cest', ci.cest),
      'fiscal', ci.fiscal) || private.order_item_label(i.item) ORDER BY i.ordinality), '[]'::jsonb)
  INTO v_items
  FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ordinality)
  LEFT JOIN public.catalog_items ci ON ci.org_id = p_org_id AND ci.id = i.item ->> 'refId'
  LEFT JOIN public.products p ON p.gtin14 = ci.gtin14;
  v_items := private.apply_derived_taxation(p_org_id, v_unit, v_items);

  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_items) x WHERE x ->> 'kind' = 'product') THEN
    RAISE EXCEPTION 'no_products' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_items) x
    WHERE x ->> 'kind' = 'product' AND x ->> 'ncm' IS NULL) THEN
    RAISE EXCEPTION 'product_without_ncm' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_document FROM public.fiscal_documents
  WHERE org_id = p_org_id AND order_id = p_order_id
    AND status IN ('pending', 'authorized', 'contingency');
  IF FOUND AND v_document.status IN ('authorized', 'contingency') THEN
    RAISE EXCEPTION 'already_issued' USING ERRCODE = '23505';
  END IF;

  IF FOUND AND v_document.access_key IS NULL
    AND v_document.buyer_tax_id IS DISTINCT FROM v_buyer THEN
    UPDATE public.fiscal_documents SET buyer_tax_id = v_buyer, updated_at = now()
    WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
  END IF;

  IF NOT FOUND THEN
    SELECT * INTO v_document FROM public.fiscal_documents
    WHERE org_id = p_org_id AND order_id = p_order_id AND status = 'rejected'
      AND environment = v_settings.environment AND number_burned_at IS NULL
    ORDER BY created_at DESC LIMIT 1;
    IF FOUND THEN
      UPDATE public.fiscal_documents SET status = 'pending', buyer_tax_id = v_buyer,
        access_key = NULL, xml = NULL, updated_at = now()
      WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
    ELSE
      INSERT INTO public.fiscal_documents (org_id, unit_id, order_id, environment, series, number,
        buyer_tax_id, created_by)
      VALUES (p_org_id, v_order.unit_id, p_order_id, v_settings.environment, v_settings.series,
        v_settings.next_number, v_buyer, private.current_uid())
      RETURNING * INTO v_document;
      UPDATE public.unit_nfce_settings SET next_number = next_number + 1, updated_at = now()
      WHERE org_id = p_org_id AND unit_id = v_order.unit_id;
    END IF;
  END IF;

  IF v_document.buyer_tax_id IS NOT NULL AND v_order.customer_id IS NOT NULL THEN
    SELECT nullif(left(btrim(u.display_name), 60), '') INTO v_buyer_name
    FROM public.customers c JOIN public.users u ON u.uid = c.user_id
    WHERE c.org_id = p_org_id AND c.id = v_order.customer_id
      AND u.tax_identity ->> 'taxId' = v_document.buyer_tax_id;
  END IF;

  PERFORM private.record_taxation(p_org_id, 'nfce', v_document.id, v_items);
  v_items := (SELECT coalesce(jsonb_agg(x - 'catalogFiscal' - 'taxation' ORDER BY n), '[]'::jsonb)
    FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(x, n));
  RETURN jsonb_build_object(
    'documentId', v_document.id,
    'pendingAccessKey', v_document.access_key,
    'environment', v_document.environment,
    'series', v_document.series,
    'number', v_document.number,
    'buyerTaxId', v_document.buyer_tax_id,
    'buyerName', v_buyer_name,
    'unit', jsonb_build_object(
      'id', v_unit.id,
      'name', v_unit.name,
      'address', v_unit.address,
      'fiscal', v_unit.fiscal,
      'taxIdentity', v_unit.tax_identity),
    'settings', jsonb_build_object(
      'stateRegistration', v_settings.state_registration,
      'cityIbgeCode', v_settings.city_ibge_code,
      'cscId', v_settings.csc_id,
      'simplesIbsCbs', v_settings.simples_ibs_cbs,
      'buyerIdThresholdCents', v_settings.buyer_id_threshold_cents,
      'offlineContingency', v_settings.offline_contingency),
    'order', jsonb_build_object(
      'id', v_order.id,
      'closedAt', v_order.closed_at,
      'paymentMethod', v_order.payment_method,
      'payments', v_order.payments,
      'cashReceivedCents', v_order.cash_received_cents,
      'invoiceNote', v_order.invoice_note,
      'discountCents', v_order.discount_cents,
      'subtotalCents', v_order.subtotal_cents,
      'items', v_items));
END;
$function$;

CREATE OR REPLACE FUNCTION public.nfe_reserve(p_org_id text, p_order_id text, p_returns_document_id text, p_return_items jsonb DEFAULT NULL::jsonb, p_customer_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_order public.orders;
  v_unit public.units;
  v_settings public.unit_nfce_settings;
  v_nfe public.unit_nfe_settings;
  v_customer_id text;
  v_returned public.nfe_documents;
  v_document public.nfe_documents;
  v_purpose text := CASE WHEN p_returns_document_id IS NULL THEN 'sale' ELSE 'return' END;
  v_snapshot jsonb;
  v_items jsonb;
  v_lines jsonb;
  v_difal jsonb;
BEGIN
  IF NOT private.can(p_org_id, 'canCharge') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_order FROM public.orders
  WHERE org_id = p_org_id AND id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.can_access_unit(p_org_id, v_order.unit_id) THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF v_order.status <> 'closed' THEN
    RAISE EXCEPTION 'order_not_closed' USING ERRCODE = 'P0001';
  END IF;
  IF NOT private.unit_runs_paid(p_org_id, v_order.unit_id)
    OR private.unit_is_paused(p_org_id, v_order.unit_id) THEN
    RAISE EXCEPTION 'plan_required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_nfe FROM public.unit_nfe_settings
  WHERE org_id = p_org_id AND unit_id = v_order.unit_id FOR UPDATE;
  IF NOT FOUND OR NOT v_nfe.enabled THEN
    RAISE EXCEPTION 'nfe_not_enabled' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO v_settings FROM public.unit_nfce_settings
  WHERE org_id = p_org_id AND unit_id = v_order.unit_id;
  IF NOT FOUND OR v_settings.certificate_secret_id IS NULL THEN
    RAISE EXCEPTION 'certificate_missing' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_unit FROM public.units WHERE org_id = p_org_id AND id = v_order.unit_id;
  IF v_unit.fiscal_kind <> 'company' THEN
    RAISE EXCEPTION 'unit_not_company' USING ERRCODE = 'P0001';
  END IF;

  IF p_returns_document_id IS NOT NULL THEN
    SELECT * INTO v_returned FROM public.nfe_documents
    WHERE org_id = p_org_id AND id = p_returns_document_id AND order_id = p_order_id FOR UPDATE;
    IF NOT FOUND OR v_returned.status <> 'authorized' OR v_returned.purpose <> 'sale' THEN
      RAISE EXCEPTION 'document_not_authorized' USING ERRCODE = 'P0001';
    END IF;
    v_snapshot := v_returned.recipient;
    v_customer_id := v_returned.customer_id;
  ELSIF p_customer_id IS NOT NULL THEN
    v_snapshot := private.customer_recipient(p_org_id, p_customer_id);
    v_customer_id := p_customer_id;
  ELSE
    RAISE EXCEPTION 'recipient_not_found' USING ERRCODE = 'P0002';
  END IF;

  SELECT jsonb_build_object('internalRate', coalesce(o.internal_rate, s.internal_rate),
      'fcpRate', coalesce(o.fcp_rate, s.fcp_rate))
  INTO v_difal
  FROM public.difal_state_rates s
  LEFT JOIN public.org_difal_rates o ON o.org_id = p_org_id AND o.state = s.state
  WHERE s.state = v_snapshot ->> 'state';

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'kind', i.item ->> 'kind',
      'refId', i.item ->> 'refId',
      'name', i.item ->> 'name',
      'quantity', (i.item ->> 'quantity')::numeric,
      'measureUnit', i.item ->> 'measureUnit',
      'unitPriceCents', (i.item ->> 'unitPriceCents')::bigint,
      'sku', ci.sku,
      'code', ci.code,
      'gtin14', ci.gtin14,
      'ncm', coalesce(ci.ncm, p.ncm),
      'cest', coalesce(ci.cest, p.cest),
      'catalogFiscal', jsonb_build_object('ncm', ci.ncm, 'cest', ci.cest),
      'fiscal', ci.fiscal,
      'index', (i.ordinality - 1)::int) || private.order_item_label(i.item)
      ORDER BY i.ordinality), '[]'::jsonb)
  INTO v_items
  FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ordinality)
  LEFT JOIN public.catalog_items ci ON ci.org_id = p_org_id AND ci.id = i.item ->> 'refId'
  LEFT JOIN public.products p ON p.gtin14 = ci.gtin14;
  v_items := private.apply_derived_taxation(p_org_id, v_unit, v_items);

  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_items) x WHERE x ->> 'kind' = 'product') THEN
    RAISE EXCEPTION 'no_products' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_items) x
    WHERE x ->> 'kind' = 'product' AND x ->> 'ncm' IS NULL) THEN
    RAISE EXCEPTION 'product_without_ncm' USING ERRCODE = 'P0001';
  END IF;

  IF v_purpose = 'sale' THEN
    SELECT * INTO v_document FROM public.nfe_documents
    WHERE org_id = p_org_id AND order_id = p_order_id AND status IN ('pending', 'authorized')
      AND purpose = 'sale';
    IF FOUND AND v_document.status = 'authorized' THEN
      RAISE EXCEPTION 'already_issued' USING ERRCODE = '23505';
    END IF;
  ELSE
    SELECT * INTO v_document FROM public.nfe_documents
    WHERE org_id = p_org_id AND returns_id = v_returned.id AND status = 'pending';
    v_lines := private.nfe_return_lines(p_org_id, v_returned, p_return_items, v_document.id);
    SELECT jsonb_agg(CASE WHEN (x ->> 'quantity')::numeric = (l ->> 'quantity')::numeric THEN x
          ELSE x - 'labelTotalCents' END || jsonb_build_object('quantity', (l ->> 'quantity')::numeric)
        ORDER BY (l ->> 'index')::int)
    INTO v_items
    FROM jsonb_array_elements(v_lines) l
    JOIN jsonb_array_elements(v_items) x ON (x ->> 'index')::int = (l ->> 'index')::int;
  END IF;

  IF v_document.id IS NOT NULL THEN
    UPDATE public.nfe_documents SET customer_id = v_customer_id,
      recipient = v_snapshot, returned_items = v_lines, updated_at = now()
    WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
  ELSE
    SELECT * INTO v_document FROM public.nfe_documents
    WHERE org_id = p_org_id AND order_id = p_order_id AND status = 'rejected'
      AND purpose = v_purpose AND returns_id IS NOT DISTINCT FROM v_returned.id
      AND environment = v_nfe.environment AND number_burned_at IS NULL
    ORDER BY created_at DESC LIMIT 1;
    IF v_document.id IS NOT NULL THEN
      UPDATE public.nfe_documents SET status = 'pending',
        customer_id = v_customer_id, recipient = v_snapshot, returned_items = v_lines, access_key = NULL, xml = NULL,
        status_code = NULL, status_message = NULL, updated_at = now()
      WHERE org_id = p_org_id AND id = v_document.id RETURNING * INTO v_document;
    ELSE
      INSERT INTO public.nfe_documents (org_id, unit_id, order_id, customer_id,
        recipient, purpose, returns_id, returned_items, environment, series, number, created_by)
      VALUES (p_org_id, v_order.unit_id, p_order_id, v_customer_id, v_snapshot, v_purpose,
        v_returned.id, v_lines, v_nfe.environment, v_nfe.series, v_nfe.next_number,
        private.current_uid())
      RETURNING * INTO v_document;
      UPDATE public.unit_nfe_settings SET next_number = next_number + 1, updated_at = now()
      WHERE org_id = p_org_id AND unit_id = v_order.unit_id;
    END IF;
  END IF;

  PERFORM private.record_taxation(p_org_id, 'nfe', v_document.id, v_items);
  v_items := (SELECT coalesce(jsonb_agg(x - 'catalogFiscal' - 'taxation' ORDER BY n), '[]'::jsonb)
    FROM jsonb_array_elements(v_items) WITH ORDINALITY AS t(x, n));
  RETURN jsonb_build_object(
    'documentId', v_document.id,
    'pendingAccessKey', v_document.access_key,
    'environment', v_document.environment,
    'series', v_document.series,
    'number', v_document.number,
    'purpose', v_document.purpose,
    'returnsAccessKey', v_returned.access_key,
    'recipient', v_snapshot,
    'difal', v_difal,
    'contingency', CASE WHEN v_nfe.contingency IS NULL THEN NULL
      ELSE jsonb_build_object('type', v_nfe.contingency, 'reason', v_nfe.contingency_reason,
        'since', v_nfe.contingency_since) END,
    'buyerTaxId', NULL,
    'unit', jsonb_build_object(
      'id', v_unit.id,
      'name', v_unit.name,
      'address', v_unit.address,
      'fiscal', v_unit.fiscal,
      'taxIdentity', v_unit.tax_identity),
    'settings', jsonb_build_object(
      'stateRegistration', v_settings.state_registration,
      'cityIbgeCode', v_settings.city_ibge_code,
      'cscId', NULL,
      'simplesIbsCbs', v_settings.simples_ibs_cbs),
    'order', jsonb_build_object(
      'id', v_order.id,
      'closedAt', v_order.closed_at,
      'paymentMethod', v_order.payment_method,
      'discountCents', v_order.discount_cents,
      'subtotalCents', v_order.subtotal_cents,
      'items', v_items));
END;
$function$;
