-- Proactive fiscal setup.
--
-- 1. Company registry lookups (CadConsultaCadastro) for NF-e customers with a
--    CNPJ, made with the issuing unit's own A1 certificate. Answers are company data (IE, situação, regime),
--    cached per CNPJ + UF so a busy org does not hit the SEFAZ again, and every
--    lookup that misses the cache is rate-limited per org. Only the nfce Edge
--    Function (service role) writes; members only ask through
--    registry_lookup_begin.
--
-- 2. DIFAL internal rates per UF are product data, the same for every company:
--    difal_state_rates is the only source. The org override UI is gone and
--    its RPCs are closed (production had no org_difal_rates rows on
--    2026-12-18); the empty table stays so issued snapshots are untouched. Values reviewed in 2026-12 against the state laws as
--    compiled by NCM Brasil (https://www.ncmbrasil.com.br/icms, revised
--    2026-08-22) and Barbieri Advogados (https://www.barbieriadvogados.com/tabela-icms-2026/):
--      AL 20.5% from 2026-04-01 (Lei 9.776/2025); FECOEP only on listed goods.
--      SE 19% + 1% FECP on every good (from 2022; law number not confirmed).
--    Every other UF already held its current modal rate. fcp_rate is kept only
--    where the fund applies to every good (RJ 2% FECP, SE 1%).

UPDATE public.difal_state_rates SET internal_rate = 20.5, fcp_rate = 0 WHERE state = 'AL';
UPDATE public.difal_state_rates SET internal_rate = 19, fcp_rate = 1 WHERE state = 'SE';

REVOKE EXECUTE ON FUNCTION public.save_org_difal_rate(text, text, numeric, numeric)
  FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.reset_org_difal_rate(text, text) FROM authenticated;

ALTER TABLE public.difal_state_rates
  ADD COLUMN reviewed_on date NOT NULL DEFAULT DATE '2026-12-18';

CREATE TABLE public.company_registry_cache (
  cnpj text NOT NULL,
  state text NOT NULL,
  result jsonb NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_registry_cache_pkey PRIMARY KEY (cnpj, state),
  CONSTRAINT company_registry_cache_cnpj CHECK (cnpj ~ '^[0-9]{14}$'),
  CONSTRAINT company_registry_cache_state CHECK (state ~ '^[A-Z]{2}$'),
  CONSTRAINT company_registry_cache_result CHECK (
    jsonb_typeof(result) = 'object'
    AND result ->> 'status' IN ('found', 'not_found', 'unsupported', 'unavailable')
    AND (result ->> 'status' <> 'found' OR (
      result ->> 'stateRegistration' ~ '^[0-9]{2,14}$'
      AND jsonb_typeof(result -> 'enabled') = 'boolean')))
);

ALTER TABLE public.company_registry_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_registry_cache FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.company_registry_cache FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_registry_cache TO service_role;

CREATE TABLE public.registry_lookup_requests (
  org_id text NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT registry_lookup_requests_org_fk FOREIGN KEY (org_id)
    REFERENCES public.orgs (org_id) ON DELETE CASCADE
);

CREATE INDEX registry_lookup_requests_org_time
  ON public.registry_lookup_requests (org_id, requested_at);

ALTER TABLE public.registry_lookup_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registry_lookup_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.registry_lookup_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.registry_lookup_requests TO service_role;

-- A member asks for a CNPJ: a fresh cached answer (30 days) comes back as is;
-- otherwise the request is counted (20 per org per hour) and NULL tells the
-- function to look it up. Raises not_allowed / invalid_lookup / rate_limited.
CREATE FUNCTION public.registry_lookup_begin(p_org_id text, p_cnpj text, p_state text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_cached jsonb;
BEGIN
  IF NOT private.is_member(p_org_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF p_cnpj !~ '^[0-9]{14}$' OR p_state !~ '^[A-Z]{2}$' THEN
    RAISE EXCEPTION 'invalid_lookup' USING ERRCODE = '22023';
  END IF;
  SELECT result INTO v_cached FROM public.company_registry_cache
  WHERE cnpj = p_cnpj AND state = p_state AND checked_at > now() - interval '30 days'
    AND result ->> 'status' IN ('found', 'not_found');
  IF v_cached IS NOT NULL THEN
    RETURN v_cached;
  END IF;
  DELETE FROM public.registry_lookup_requests WHERE requested_at < now() - interval '1 day';
  IF (SELECT count(*) FROM public.registry_lookup_requests
      WHERE org_id = p_org_id AND requested_at > now() - interval '1 hour') >= 20 THEN
    RAISE EXCEPTION 'rate_limited' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.registry_lookup_requests (org_id) VALUES (p_org_id);
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.registry_lookup_begin(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registry_lookup_begin(text, text, text)
  TO authenticated, service_role;

CREATE FUNCTION public.registry_lookup_store(p_cnpj text, p_state text, p_result jsonb)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.company_registry_cache (cnpj, state, result, checked_at)
  VALUES (p_cnpj, p_state, p_result, now())
  ON CONFLICT (cnpj, state) DO UPDATE SET result = excluded.result, checked_at = excluded.checked_at;
$$;

REVOKE ALL ON FUNCTION public.registry_lookup_store(text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.registry_lookup_store(text, text, jsonb) TO service_role;
