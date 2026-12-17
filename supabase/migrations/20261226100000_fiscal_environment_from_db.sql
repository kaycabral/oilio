-- The SEFAZ/Sefin environment is a property of the deployment, not a per-unit
-- choice: private.fiscal_config holds it (homologation everywhere; production
-- set once on the production project). The save RPCs stop taking it from the
-- client and a trigger pins every settings row to it.

CREATE TABLE private.fiscal_config (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  environment text NOT NULL DEFAULT 'homologation'
    CHECK (environment IN ('homologation', 'production'))
);
INSERT INTO private.fiscal_config DEFAULT VALUES;
REVOKE ALL ON private.fiscal_config FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.fiscal_environment()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$ SELECT environment FROM private.fiscal_config $$;
REVOKE EXECUTE ON FUNCTION private.fiscal_environment() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.pin_fiscal_environment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
BEGIN
  NEW.environment := private.fiscal_environment();
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.pin_fiscal_environment() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER pin_fiscal_environment BEFORE INSERT OR UPDATE ON public.unit_nfce_settings
  FOR EACH ROW EXECUTE FUNCTION private.pin_fiscal_environment();
UPDATE public.unit_nfce_settings SET environment = private.fiscal_environment();

CREATE TRIGGER pin_fiscal_environment BEFORE INSERT OR UPDATE ON public.unit_nfe_settings
  FOR EACH ROW EXECUTE FUNCTION private.pin_fiscal_environment();
UPDATE public.unit_nfe_settings SET environment = private.fiscal_environment();

CREATE TRIGGER pin_fiscal_environment BEFORE INSERT OR UPDATE ON public.unit_nfse_settings
  FOR EACH ROW EXECUTE FUNCTION private.pin_fiscal_environment();
UPDATE public.unit_nfse_settings SET environment = private.fiscal_environment();

DROP FUNCTION public.save_unit_nfce_settings(text, text, boolean, text, text, text, integer, integer, text, text, text, text, text, text, numeric, numeric, numeric, text, text, boolean);
CREATE FUNCTION public.save_unit_nfce_settings(p_org_id text, p_unit_id text, p_enabled boolean, p_state_registration text, p_city_ibge_code text, p_series integer, p_next_number integer, p_csc_id text, p_csc_secret text, p_default_cfop text, p_default_csosn text, p_default_pis_cofins_cst text, p_default_icms_cst text, p_default_icms_rate numeric, p_default_pis_rate numeric, p_default_cofins_rate numeric, p_default_ibs_cbs_cst text, p_default_ibs_cbs_classification text, p_simples_ibs_cbs boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND environment = private.fiscal_environment()
      AND series = p_series AND number >= p_next_number) THEN
    RAISE EXCEPTION 'number_already_used' USING ERRCODE = '23505';
  END IF;

  UPDATE public.unit_nfce_settings SET
    enabled = p_enabled,
    environment = private.fiscal_environment(),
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
$function$;
REVOKE ALL ON FUNCTION public.save_unit_nfce_settings(text, text, boolean, text, text, integer, integer, text, text, text, text, text, text, numeric, numeric, numeric, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_unit_nfce_settings(text, text, boolean, text, text, integer, integer, text, text, text, text, text, text, numeric, numeric, numeric, text, text, boolean) TO authenticated, service_role;

DROP FUNCTION public.save_unit_nfe_settings(text, text, boolean, text, integer, integer);
CREATE FUNCTION public.save_unit_nfe_settings(p_org_id text, p_unit_id text, p_enabled boolean, p_series integer, p_next_number integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.units
    WHERE org_id = p_org_id AND id = p_unit_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'unit_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF p_enabled AND NOT EXISTS (SELECT 1 FROM public.unit_nfce_settings
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND certificate_secret_id IS NOT NULL
      AND state_registration IS NOT NULL) THEN
    RAISE EXCEPTION 'nfce_not_configured' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.nfe_documents
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND environment = private.fiscal_environment()
      AND series = p_series AND number >= p_next_number) THEN
    RAISE EXCEPTION 'number_already_used' USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.unit_nfe_settings AS s (org_id, unit_id, enabled, environment, series,
    next_number)
  VALUES (p_org_id, p_unit_id, p_enabled, private.fiscal_environment(), p_series, p_next_number)
  ON CONFLICT (org_id, unit_id) DO UPDATE SET
    enabled = excluded.enabled,
    environment = excluded.environment,
    series = excluded.series,
    next_number = excluded.next_number,
    updated_at = now();
END;
$function$;
REVOKE ALL ON FUNCTION public.save_unit_nfe_settings(text, text, boolean, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_unit_nfe_settings(text, text, boolean, integer, integer) TO authenticated, service_role;

DROP FUNCTION public.save_unit_nfse_settings(text, text, boolean, text, text, text, integer, integer, text, text, numeric, smallint, boolean, text, text, text, numeric);
CREATE FUNCTION public.save_unit_nfse_settings(p_org_id text, p_unit_id text, p_enabled boolean, p_municipal_registration text, p_city_ibge_code text, p_series integer, p_next_number integer, p_default_national_code text, p_default_nbs text, p_iss_rate numeric, p_special_regime smallint, p_ibs_cbs boolean, p_operation_code text, p_default_ibs_cbs_cst text, p_default_ibs_cbs_classification text, p_simples_tax_rate numeric DEFAULT NULL::numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.units
    WHERE org_id = p_org_id AND id = p_unit_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'unit_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF EXISTS (SELECT 1 FROM public.nfse_documents
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND environment = private.fiscal_environment()
      AND series = p_series AND number >= p_next_number) THEN
    RAISE EXCEPTION 'number_already_used' USING ERRCODE = '23505';
  END IF;

  INSERT INTO public.unit_nfse_settings AS s (org_id, unit_id, enabled, environment,
    municipal_registration, city_ibge_code, series, next_number, default_national_code,
    default_nbs, iss_rate, simples_tax_rate, special_regime, ibs_cbs, operation_code,
    default_ibs_cbs_cst, default_ibs_cbs_classification)
  VALUES (p_org_id, p_unit_id, p_enabled, private.fiscal_environment(),
    nullif(btrim(coalesce(p_municipal_registration, '')), ''),
    nullif(btrim(coalesce(p_city_ibge_code, '')), ''), p_series, p_next_number,
    nullif(btrim(coalesce(p_default_national_code, '')), ''),
    nullif(btrim(coalesce(p_default_nbs, '')), ''), p_iss_rate, p_simples_tax_rate,
    p_special_regime, p_ibs_cbs, p_operation_code, p_default_ibs_cbs_cst,
    p_default_ibs_cbs_classification)
  ON CONFLICT (org_id, unit_id) DO UPDATE SET
    enabled = excluded.enabled,
    environment = excluded.environment,
    municipal_registration = excluded.municipal_registration,
    city_ibge_code = excluded.city_ibge_code,
    series = excluded.series,
    next_number = excluded.next_number,
    default_national_code = excluded.default_national_code,
    default_nbs = excluded.default_nbs,
    iss_rate = excluded.iss_rate,
    simples_tax_rate = excluded.simples_tax_rate,
    special_regime = excluded.special_regime,
    ibs_cbs = excluded.ibs_cbs,
    operation_code = excluded.operation_code,
    default_ibs_cbs_cst = excluded.default_ibs_cbs_cst,
    default_ibs_cbs_classification = excluded.default_ibs_cbs_classification,
    updated_at = now();
END;
$function$;
REVOKE ALL ON FUNCTION public.save_unit_nfse_settings(text, text, boolean, text, text, integer, integer, text, text, numeric, smallint, boolean, text, text, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_unit_nfse_settings(text, text, boolean, text, text, integer, integer, text, text, numeric, smallint, boolean, text, text, text, numeric) TO authenticated, service_role;
