-- Consulta cadastro (NfeConsultaCadastro): after the A1 certificate is stored,
-- the nfce function asks the state's SEFAZ what it holds for the unit's CNPJ
-- and records the answer here. An empty Inscrição Estadual is filled with the
-- enabled one found; a typed one is kept, and the app flags any divergence.
-- States without the service, or unreachable from Deno, record `unsupported`
-- or `unavailable` and the IE stays manual.

ALTER TABLE public.unit_nfce_settings
  ADD COLUMN registry_check jsonb,
  ADD CONSTRAINT unit_nfce_settings_registry_check_shape CHECK (registry_check IS NULL OR (
    jsonb_typeof(registry_check) = 'object'
    AND registry_check ->> 'status' IN ('found', 'not_found', 'unsupported', 'unavailable')
    AND jsonb_typeof(registry_check -> 'checkedAt') = 'string'
    AND (registry_check ->> 'status' <> 'found' OR (
      registry_check ->> 'stateRegistration' ~ '^[0-9]{2,14}$'
      AND jsonb_typeof(registry_check -> 'enabled') = 'boolean'))));

GRANT SELECT (registry_check) ON public.unit_nfce_settings TO authenticated;

-- Service role: records the lookup and fills an empty IE with the enabled one.
CREATE FUNCTION public.nfce_record_registry(p_org_id text, p_unit_id text, p_check jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.unit_nfce_settings (org_id, unit_id) VALUES (p_org_id, p_unit_id)
  ON CONFLICT DO NOTHING;
  UPDATE public.unit_nfce_settings SET
    registry_check = p_check,
    state_registration = CASE
      WHEN state_registration IS NULL
        AND p_check ->> 'status' = 'found'
        AND (p_check ->> 'enabled')::boolean
      THEN p_check ->> 'stateRegistration'
      ELSE state_registration
    END,
    updated_at = now()
  WHERE org_id = p_org_id AND unit_id = p_unit_id;
END;
$$;

REVOKE ALL ON FUNCTION public.nfce_record_registry(text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfce_record_registry(text, text, jsonb) TO service_role;
