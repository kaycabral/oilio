-- Sale payments (#489): an order can be paid with several methods (split),
-- the cash handed over is kept so the NFC-e carries vPag/vTroco, and an
-- optional note goes to the invoice's infCpl. close_order takes the split
-- atomically and writes one cash movement per method; undoing a close reverses
-- every movement of that close.

ALTER TABLE public.orders
  ADD COLUMN payments jsonb,
  ADD COLUMN cash_received_cents bigint,
  ADD COLUMN invoice_note text,
  ADD CONSTRAINT orders_payments_shape CHECK (payments IS NULL OR jsonb_typeof(payments) = 'array'),
  ADD CONSTRAINT orders_cash_received_non_negative CHECK (cash_received_cents IS NULL OR cash_received_cents >= 0),
  ADD CONSTRAINT orders_invoice_note_length CHECK (invoice_note IS NULL OR char_length(invoice_note) <= 500);

UPDATE public.orders
SET payments = jsonb_build_array(jsonb_build_object('method', payment_method, 'amountCents', total_cents))
WHERE status = 'closed' AND payment_method IS NOT NULL;

DROP FUNCTION public.close_order(text, text, boolean, jsonb, text, text);

CREATE FUNCTION public.close_order(p_org_id text, p_order_id text, p_accrue_commissions boolean,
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
    coalesce(round(sum((i.item ->> 'quantity')::numeric * (i.item ->> 'unitPriceCents')::numeric)
      FILTER (WHERE private.order_item_is_sale(i.item))), 0)::bigint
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
        SELECT round((i.item ->> 'quantity')::numeric * (i.item ->> 'unitPriceCents')::numeric)::bigint AS item_total
      ) t
      CROSS JOIN LATERAL (
        SELECT private.member_service_commission(p_org_id, i.item ->> 'attributedUserId', i.item) AS rule
      ) r
      WHERE private.order_item_is_sale(i.item)
        AND r.rule IS NOT NULL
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

CREATE OR REPLACE FUNCTION private.undo_closed_order(p_org_id text, p_order_id text, p_window interval)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := private.current_uid();
  v_order public.orders;
  v_covered numeric;
  v_now timestamptz := now();
BEGIN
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
  IF private.order_has_live_invoice(p_org_id, v_order.id) THEN
    RAISE EXCEPTION 'invoice_issued' USING ERRCODE = 'P0001';
  END IF;
  IF p_window IS NOT NULL AND (v_order.closed_at IS NULL OR v_now - v_order.closed_at > p_window) THEN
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
    WHERE id = coalesce(v_order.covered_subscription_id, (
      SELECT s.id FROM public.subscriptions s
      WHERE s.org_id = p_org_id AND s.customer_id = v_order.customer_id AND s.status = 'active'
      ORDER BY s.created_at, s.id LIMIT 1
    )) AND org_id = p_org_id;
  END IF;

  UPDATE public.catalog_items c
  SET unit_stock = jsonb_set(c.unit_stock, ARRAY[v_order.unit_id],
        to_jsonb(coalesce((c.unit_stock ->> v_order.unit_id)::numeric, 0) + d.quantity)),
      updated_at = v_now
  FROM (
    SELECT i.item ->> 'refId' AS ref_id, sum((i.item ->> 'quantity')::numeric) AS quantity
    FROM jsonb_array_elements(v_order.items) AS i(item)
    WHERE i.item ->> 'kind' = 'product'
    GROUP BY 1
  ) d
  WHERE c.org_id = p_org_id AND c.id = d.ref_id AND c.kind = 'product';

  INSERT INTO public.cash_movements (
    org_id, id, unit_id, kind, direction, amount_cents, payment_method, order_id,
    expense_category_id, description, recorded_by_uid, created_at)
  SELECT p_org_id, gen_random_uuid()::text, m.unit_id, 'sale_reversal', 'out',
    m.amount_cents, m.payment_method, p_order_id, NULL,
    'Estorno — fechamento desfeito', v_uid, v_now
  FROM public.cash_movements m
  WHERE m.org_id = p_org_id AND m.order_id = p_order_id AND m.kind = 'sale'
    AND m.created_at = (
      SELECT max(l.created_at) FROM public.cash_movements l
      WHERE l.org_id = p_org_id AND l.order_id = p_order_id AND l.kind = 'sale'
    )
  ORDER BY m.id;

  DELETE FROM public.commissions WHERE org_id = p_org_id AND order_id = p_order_id;

  IF v_order.appointment_id IS NOT NULL THEN
    UPDATE public.appointments SET status = 'in_service', updated_at = now()
    WHERE org_id = p_org_id AND id = v_order.appointment_id AND status = 'completed';
  END IF;

  UPDATE public.orders
  SET status = 'open', closed_at = NULL, payment_method = NULL, covered_subscription_id = NULL,
      payments = NULL, cash_received_cents = NULL,
      updated_at = v_now
  WHERE org_id = p_org_id AND id = p_order_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.nfce_reserve(p_org_id text, p_order_id text, p_buyer_tax_id text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_order public.orders;
  v_unit public.units;
  v_settings public.unit_nfce_settings;
  v_document public.fiscal_documents;
  v_buyer text := nullif(regexp_replace(coalesce(p_buyer_tax_id, ''), '\D', '', 'g'), '');
  v_items jsonb;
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
      'fiscal', ci.fiscal) ORDER BY i.ordinality), '[]'::jsonb)
  INTO v_items
  FROM jsonb_array_elements(v_order.items) WITH ORDINALITY AS i(item, ordinality)
  LEFT JOIN public.catalog_items ci ON ci.org_id = p_org_id AND ci.id = i.item ->> 'refId'
  LEFT JOIN public.products p ON p.gtin14 = ci.gtin14;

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

  RETURN jsonb_build_object(
    'documentId', v_document.id,
    'pendingAccessKey', v_document.access_key,
    'environment', v_document.environment,
    'series', v_document.series,
    'number', v_document.number,
    'buyerTaxId', v_document.buyer_tax_id,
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
      'defaultCfop', v_settings.default_cfop,
      'defaultCsosn', v_settings.default_csosn,
      'defaultPisCofinsCst', v_settings.default_pis_cofins_cst,
      'defaultIcmsCst', v_settings.default_icms_cst,
      'defaultIcmsRate', v_settings.default_icms_rate,
      'defaultPisRate', v_settings.default_pis_rate,
      'defaultCofinsRate', v_settings.default_cofins_rate,
      'defaultIbsCbsCst', v_settings.default_ibs_cbs_cst,
      'defaultIbsCbsClassification', v_settings.default_ibs_cbs_classification,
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
$$;

REVOKE EXECUTE ON FUNCTION public.close_order(text, text, boolean, jsonb, text, text, jsonb, bigint, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_order(text, text, boolean, jsonb, text, text, jsonb, bigint, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION private.undo_closed_order(text, text, interval) FROM PUBLIC, anon, authenticated;
