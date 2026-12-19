-- ISS rate suggestion for the NFS-e settings, read from the ADN "Parâmetros
-- Municipais" API (Padrão Nacional) with the unit's own A1 certificate.
-- Answers are public municipal data, the same for every company, cached per
-- municipality + cTribNac: found / not_found for 7 days, unavailable for 10
-- minutes so a failing API is not hit on every page load. Only the nfse Edge
-- Function (service role) writes; members who manage the unit only ask
-- through nfse_iss_lookup_begin. Nothing here changes saved settings.

CREATE TABLE public.nfse_iss_rate_cache (
  city_ibge_code text NOT NULL,
  national_code text NOT NULL,
  result jsonb NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT nfse_iss_rate_cache_pkey PRIMARY KEY (city_ibge_code, national_code),
  CONSTRAINT nfse_iss_rate_cache_city CHECK (city_ibge_code ~ '^[0-9]{7}$'),
  CONSTRAINT nfse_iss_rate_cache_code CHECK (national_code ~ '^[0-9]{6}$'),
  CONSTRAINT nfse_iss_rate_cache_result CHECK (
    jsonb_typeof(result) = 'object'
    AND result ->> 'status' IN ('found', 'not_found', 'unavailable')
    AND (result ->> 'status' <> 'found'
      OR coalesce(jsonb_typeof(result -> 'rates') = 'array', false)))
);

ALTER TABLE public.nfse_iss_rate_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nfse_iss_rate_cache FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.nfse_iss_rate_cache FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.nfse_iss_rate_cache TO service_role;

-- A manager of the unit asks: a fresh cached answer comes back as is; NULL
-- tells the function to look it up. Raises not_allowed / unit_not_found /
-- invalid_lookup.
CREATE FUNCTION public.nfse_iss_lookup_begin(
  p_org_id text, p_unit_id text, p_city_ibge_code text, p_national_code text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.units
    WHERE org_id = p_org_id AND id = p_unit_id AND archived_at IS NULL) THEN
    RAISE EXCEPTION 'unit_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF p_city_ibge_code !~ '^[0-9]{7}$' OR p_national_code !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'invalid_lookup' USING ERRCODE = '22023';
  END IF;
  RETURN (SELECT result FROM public.nfse_iss_rate_cache
    WHERE city_ibge_code = p_city_ibge_code AND national_code = p_national_code
      AND checked_at > now() - CASE WHEN result ->> 'status' = 'unavailable'
        THEN interval '10 minutes' ELSE interval '7 days' END);
END;
$$;

REVOKE ALL ON FUNCTION public.nfse_iss_lookup_begin(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfse_iss_lookup_begin(text, text, text, text)
  TO authenticated, service_role;

CREATE FUNCTION public.nfse_iss_lookup_store(
  p_city_ibge_code text, p_national_code text, p_result jsonb)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.nfse_iss_rate_cache (city_ibge_code, national_code, result, checked_at)
  VALUES (p_city_ibge_code, p_national_code, p_result, now())
  ON CONFLICT (city_ibge_code, national_code)
    DO UPDATE SET result = excluded.result, checked_at = excluded.checked_at;
$$;

REVOKE ALL ON FUNCTION public.nfse_iss_lookup_store(text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfse_iss_lookup_store(text, text, jsonb) TO service_role;
