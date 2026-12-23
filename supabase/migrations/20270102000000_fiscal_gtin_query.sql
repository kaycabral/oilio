-- Internal query of the SEFAZ GTIN registry (Cadastro Centralizado de GTIN,
-- NT 2022.001) through the nfce function, replacing the probe. Each call to
-- SEFAZ takes a slot here first: the switch starts off, calls of one org keep a
-- minimum interval and a daily cap, and the count lives in the table so a
-- restart of the function cannot bypass it. An org only queries GTINs of its
-- own catalog, with its own certificate.

DROP FUNCTION private.probe_gtin_lookup(text, text[]);

CREATE TABLE private.fiscal_gtin_query_config (
  id boolean PRIMARY KEY DEFAULT true,
  enabled boolean NOT NULL DEFAULT false,
  daily_cap integer NOT NULL DEFAULT 300,
  min_interval_ms integer NOT NULL DEFAULT 2000,
  CONSTRAINT fiscal_gtin_query_config_singleton CHECK (id),
  CONSTRAINT fiscal_gtin_query_config_daily_cap_nonneg CHECK (daily_cap >= 0),
  CONSTRAINT fiscal_gtin_query_config_min_interval CHECK (min_interval_ms >= 1000)
);

INSERT INTO private.fiscal_gtin_query_config DEFAULT VALUES;

CREATE TABLE private.fiscal_gtin_query_usage (
  org_id text NOT NULL,
  day date NOT NULL,
  calls integer NOT NULL DEFAULT 0,
  last_call_at timestamptz NOT NULL,
  CONSTRAINT fiscal_gtin_query_usage_pkey PRIMARY KEY (org_id, day),
  CONSTRAINT fiscal_gtin_query_usage_calls_nonneg CHECK (calls >= 0)
);

REVOKE ALL ON private.fiscal_gtin_query_config, private.fiscal_gtin_query_usage
  FROM PUBLIC, anon, authenticated, service_role;

-- Takes one slot for a call to SEFAZ: 'ok', 'throttled' (wait the interval),
-- 'rate_limited' (daily cap reached), 'disabled' or 'not_in_catalog'.
CREATE FUNCTION public.claim_fiscal_gtin_query(p_org_id text, p_gtin text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_config private.fiscal_gtin_query_config;
  v_gtin14 text;
  v_day date := (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_usage private.fiscal_gtin_query_usage;
BEGIN
  IF p_org_id IS NULL OR p_gtin IS NULL OR p_gtin !~ '^([0-9]{8}|[0-9]{12,14})$' THEN
    RAISE EXCEPTION 'malformed request' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_config FROM private.fiscal_gtin_query_config WHERE id;
  IF NOT coalesce(v_config.enabled, false) THEN
    RETURN 'disabled';
  END IF;
  v_gtin14 := lpad(p_gtin, 14, '0');
  IF NOT EXISTS (
    SELECT 1 FROM public.catalog_items WHERE org_id = p_org_id AND gtin14 = v_gtin14
  ) THEN
    RETURN 'not_in_catalog';
  END IF;
  INSERT INTO private.fiscal_gtin_query_usage (org_id, day, calls, last_call_at)
  VALUES (p_org_id, v_day, 0, '-infinity')
  ON CONFLICT (org_id, day) DO NOTHING;
  SELECT * INTO v_usage FROM private.fiscal_gtin_query_usage
  WHERE org_id = p_org_id AND day = v_day FOR UPDATE;
  IF v_usage.calls >= v_config.daily_cap THEN
    RETURN 'rate_limited';
  END IF;
  IF EXISTS (
    SELECT 1 FROM private.fiscal_gtin_query_usage
    WHERE org_id = p_org_id
      AND last_call_at > clock_timestamp() - make_interval(secs => v_config.min_interval_ms / 1000.0)
  ) THEN
    RETURN 'throttled';
  END IF;
  UPDATE private.fiscal_gtin_query_usage
  SET calls = calls + 1, last_call_at = clock_timestamp()
  WHERE org_id = p_org_id AND day = v_day;
  RETURN 'ok';
END
$$;

-- Which org's certificate answers for a GTIN: an org that sells it (it is in its
-- catalog) and has an NFC-e certificate, the preferred org first. None while
-- the switch is off, so callers skip the query without trying.
CREATE FUNCTION public.fiscal_gtin_query_org(p_gtin14 text, p_preferred_org_id text DEFAULT NULL)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT ci.org_id
  FROM public.catalog_items ci
  JOIN public.unit_nfce_settings s
    ON s.org_id = ci.org_id AND s.certificate_secret_id IS NOT NULL
  WHERE ci.gtin14 = p_gtin14
    AND (SELECT enabled FROM private.fiscal_gtin_query_config WHERE id)
  GROUP BY ci.org_id
  ORDER BY (ci.org_id = p_preferred_org_id) IS TRUE DESC, max(s.certificate_not_after) DESC NULLS LAST, ci.org_id
  LIMIT 1
$$;

REVOKE ALL ON FUNCTION public.claim_fiscal_gtin_query(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fiscal_gtin_query_org(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_fiscal_gtin_query(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.fiscal_gtin_query_org(text, text) TO service_role;
