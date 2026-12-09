-- NFC-e for any regime and product: per-product taxation, regular-regime and
-- IBS/CBS defaults on the unit, and voiding (inutilização) of skipped numbers.
--
-- catalog_items.fiscal holds a product's own taxation; any field left out
-- falls back to the unit's defaults: origin, cfop, icms {code, rate,
-- baseReduction}, pisCofins {cst, pisRate, cofinsRate}, ibsCbs {cst,
-- classification}.

ALTER TABLE public.catalog_items
  ADD COLUMN fiscal jsonb,
  ADD CONSTRAINT catalog_items_fiscal_shape CHECK (fiscal IS NULL OR (
    jsonb_typeof(fiscal) = 'object'
    AND (fiscal ->> 'origin' IS NULL OR fiscal ->> 'origin' ~ '^[0-8]$')
    AND (fiscal ->> 'cfop' IS NULL OR fiscal ->> 'cfop' ~ '^[0-9]{4}$')
    AND (fiscal #>> '{icms,code}' IS NULL OR fiscal #>> '{icms,code}' ~ '^[0-9]{2,3}$')
    AND (fiscal #>> '{pisCofins,cst}' IS NULL OR fiscal #>> '{pisCofins,cst}' ~ '^[0-9]{2}$')
    AND (fiscal #>> '{ibsCbs,cst}' IS NULL OR fiscal #>> '{ibsCbs,cst}' ~ '^[0-9]{3}$')
    AND (fiscal #>> '{ibsCbs,classification}' IS NULL
      OR fiscal #>> '{ibsCbs,classification}' ~ '^[0-9]{6}$')));

ALTER TABLE public.unit_nfce_settings
  DROP CONSTRAINT unit_nfce_settings_csosn_check,
  ADD COLUMN default_icms_cst text NOT NULL DEFAULT '00',
  ADD COLUMN default_icms_rate numeric(7, 4) NOT NULL DEFAULT 0,
  ADD COLUMN default_pis_rate numeric(7, 4) NOT NULL DEFAULT 0,
  ADD COLUMN default_cofins_rate numeric(7, 4) NOT NULL DEFAULT 0,
  ADD COLUMN default_ibs_cbs_cst text NOT NULL DEFAULT '000',
  ADD COLUMN default_ibs_cbs_classification text NOT NULL DEFAULT '000001',
  ADD COLUMN simples_ibs_cbs boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT unit_nfce_settings_csosn_check
    CHECK (default_csosn IN ('101', '102', '103', '300', '400', '500', '900')),
  ADD CONSTRAINT unit_nfce_settings_icms_cst_check
    CHECK (default_icms_cst IN ('00', '20', '40', '41', '50', '60', '90')),
  ADD CONSTRAINT unit_nfce_settings_rates_range CHECK (
    default_icms_rate BETWEEN 0 AND 100 AND default_pis_rate BETWEEN 0 AND 100
    AND default_cofins_rate BETWEEN 0 AND 100),
  ADD CONSTRAINT unit_nfce_settings_ibs_cbs_format CHECK (
    default_ibs_cbs_cst ~ '^[0-9]{3}$' AND default_ibs_cbs_classification ~ '^[0-9]{6}$');

GRANT SELECT (default_icms_cst, default_icms_rate, default_pis_rate, default_cofins_rate,
  default_ibs_cbs_cst, default_ibs_cbs_classification, simples_ibs_cbs)
  ON public.unit_nfce_settings TO authenticated;

CREATE TABLE public.fiscal_number_voids (
  org_id text NOT NULL,
  id text NOT NULL DEFAULT gen_random_uuid()::text,
  unit_id text NOT NULL,
  model smallint NOT NULL DEFAULT 65,
  environment text NOT NULL,
  series integer NOT NULL,
  first_number integer NOT NULL,
  last_number integer NOT NULL,
  reason text NOT NULL,
  protocol text NOT NULL,
  xml text NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fiscal_number_voids_pkey PRIMARY KEY (org_id, id),
  CONSTRAINT fiscal_number_voids_unit_fk FOREIGN KEY (org_id, unit_id)
    REFERENCES public.units (org_id, id) ON DELETE RESTRICT,
  CONSTRAINT fiscal_number_voids_model_check CHECK (model IN (55, 65)),
  CONSTRAINT fiscal_number_voids_environment_check
    CHECK (environment IN ('homologation', 'production')),
  CONSTRAINT fiscal_number_voids_range CHECK (first_number >= 1 AND last_number >= first_number),
  CONSTRAINT fiscal_number_voids_reason_length CHECK (char_length(btrim(reason)) BETWEEN 15 AND 255)
);

CREATE INDEX fiscal_number_voids_unit ON public.fiscal_number_voids (org_id, unit_id);

ALTER TABLE public.fiscal_number_voids ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_number_voids FORCE ROW LEVEL SECURITY;
GRANT SELECT (org_id, id, unit_id, model, environment, series, first_number, last_number,
  reason, protocol, created_by, created_at)
  ON public.fiscal_number_voids TO authenticated;
CREATE POLICY "fiscal_number_voids: members read" ON public.fiscal_number_voids
  FOR SELECT TO authenticated
  USING (private.is_member(org_id) AND private.can_access_unit(org_id, unit_id));

DROP FUNCTION public.save_unit_nfce_settings(text, text, boolean, text, text, text, integer,
  integer, text, text, text, text, text);

CREATE FUNCTION public.save_unit_nfce_settings(
  p_org_id text, p_unit_id text, p_enabled boolean, p_environment text,
  p_state_registration text, p_city_ibge_code text, p_series integer, p_next_number integer,
  p_csc_id text, p_csc_secret text, p_default_cfop text, p_default_csosn text,
  p_default_pis_cofins_cst text, p_default_icms_cst text, p_default_icms_rate numeric,
  p_default_pis_rate numeric, p_default_cofins_rate numeric, p_default_ibs_cbs_cst text,
  p_default_ibs_cbs_classification text, p_simples_ibs_cbs boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_settings public.unit_nfce_settings;
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.units
    WHERE org_id = p_org_id AND id = p_unit_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'unit_not_found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.unit_nfce_settings (org_id, unit_id) VALUES (p_org_id, p_unit_id)
  ON CONFLICT DO NOTHING;
  SELECT * INTO v_settings FROM public.unit_nfce_settings
  WHERE org_id = p_org_id AND unit_id = p_unit_id FOR UPDATE;

  IF EXISTS (SELECT 1 FROM public.fiscal_documents
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND environment = p_environment
      AND series = p_series AND number >= p_next_number) THEN
    RAISE EXCEPTION 'number_already_used' USING ERRCODE = '23505';
  END IF;

  UPDATE public.unit_nfce_settings SET
    enabled = p_enabled,
    environment = p_environment,
    state_registration = nullif(regexp_replace(coalesce(p_state_registration, ''), '\D', '', 'g'), ''),
    city_ibge_code = nullif(btrim(p_city_ibge_code), ''),
    series = p_series,
    next_number = p_next_number,
    csc_id = nullif(btrim(p_csc_id), ''),
    csc_secret_id = CASE WHEN nullif(btrim(p_csc_secret), '') IS NULL THEN v_settings.csc_secret_id
      ELSE private.replace_secret(v_settings.csc_secret_id, btrim(p_csc_secret),
        'nfce-csc:' || p_org_id || ':' || p_unit_id) END,
    default_cfop = p_default_cfop,
    default_csosn = p_default_csosn,
    default_pis_cofins_cst = p_default_pis_cofins_cst,
    default_icms_cst = p_default_icms_cst,
    default_icms_rate = p_default_icms_rate,
    default_pis_rate = p_default_pis_rate,
    default_cofins_rate = p_default_cofins_rate,
    default_ibs_cbs_cst = p_default_ibs_cbs_cst,
    default_ibs_cbs_classification = p_default_ibs_cbs_classification,
    simples_ibs_cbs = p_simples_ibs_cbs,
    updated_at = now()
  WHERE org_id = p_org_id AND unit_id = p_unit_id;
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
  WHERE org_id = p_org_id AND order_id = p_order_id AND status IN ('pending', 'authorized');
  IF FOUND AND v_document.status = 'authorized' THEN
    RAISE EXCEPTION 'already_issued' USING ERRCODE = '23505';
  END IF;

  IF NOT FOUND THEN
    SELECT * INTO v_document FROM public.fiscal_documents
    WHERE org_id = p_org_id AND order_id = p_order_id AND status = 'rejected'
      AND environment = v_settings.environment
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
      'simplesIbsCbs', v_settings.simples_ibs_cbs),
    'order', jsonb_build_object(
      'id', v_order.id,
      'closedAt', v_order.closed_at,
      'paymentMethod', v_order.payment_method,
      'discountCents', v_order.discount_cents,
      'subtotalCents', v_order.subtotal_cents,
      'items', v_items));
END;
$$;

-- Called as the user: checks who may void and that no issued document uses
-- the range, and returns what the request needs.
CREATE FUNCTION public.nfce_begin_void(p_org_id text, p_unit_id text, p_series integer,
  p_first_number integer, p_last_number integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_settings public.unit_nfce_settings;
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_settings FROM public.unit_nfce_settings
  WHERE org_id = p_org_id AND unit_id = p_unit_id;
  IF NOT FOUND OR v_settings.certificate_secret_id IS NULL THEN
    RAISE EXCEPTION 'nfce_not_configured' USING ERRCODE = 'P0001';
  END IF;
  IF p_first_number < 1 OR p_last_number < p_first_number THEN
    RAISE EXCEPTION 'invalid_range' USING ERRCODE = '22023';
  END IF;
  IF p_series = v_settings.series AND p_last_number >= v_settings.next_number THEN
    RAISE EXCEPTION 'number_not_reached' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.fiscal_documents
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND environment = v_settings.environment
      AND series = p_series AND number BETWEEN p_first_number AND p_last_number
      AND status IN ('pending', 'authorized', 'cancelled', 'denied')) THEN
    RAISE EXCEPTION 'number_in_use' USING ERRCODE = '23505';
  END IF;
  RETURN jsonb_build_object(
    'environment', v_settings.environment,
    'state', (SELECT u.address ->> 'state' FROM public.units u
      WHERE u.org_id = p_org_id AND u.id = p_unit_id),
    'cnpj', (SELECT regexp_replace(coalesce(u.fiscal ->> 'taxId', ''), '\D', '', 'g')
      FROM public.units u WHERE u.org_id = p_org_id AND u.id = p_unit_id));
END;
$$;

-- Service role: stores a voided range.
CREATE FUNCTION public.nfce_finish_void(p_org_id text, p_unit_id text, p_environment text,
  p_series integer, p_first_number integer, p_last_number integer, p_reason text,
  p_protocol text, p_xml text, p_created_by text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.fiscal_number_voids (org_id, unit_id, environment, series, first_number,
    last_number, reason, protocol, xml, created_by)
  VALUES (p_org_id, p_unit_id, p_environment, p_series, p_first_number, p_last_number,
    btrim(p_reason), p_protocol, p_xml, p_created_by)
$$;

REVOKE ALL ON FUNCTION public.save_unit_nfce_settings(text, text, boolean, text, text, text,
  integer, integer, text, text, text, text, text, text, numeric, numeric, numeric, text, text,
  boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_unit_nfce_settings(text, text, boolean, text, text, text,
  integer, integer, text, text, text, text, text, text, numeric, numeric, numeric, text, text,
  boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.nfce_begin_void(text, text, integer, integer, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfce_begin_void(text, text, integer, integer, integer)
  TO authenticated;
REVOKE ALL ON FUNCTION public.nfce_finish_void(text, text, text, integer, integer, integer, text,
  text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfce_finish_void(text, text, text, integer, integer, integer,
  text, text, text, text) TO service_role;
