-- Org-level feature flags: a feature is on only for the orgs listed here, so a
-- rollout reaches selected orgs first. Members read their own org's flags; only
-- the service role writes them. Notas de compra (inbound_nfe) is the first:
-- without the flag the page, the navigation, the server actions, the hourly
-- sync and the nfce function refuse it, whatever the unit's own switch says.

CREATE TABLE public.org_features (
  org_id text NOT NULL,
  feature text NOT NULL,
  enabled_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds', now()),
  CONSTRAINT org_features_pkey PRIMARY KEY (org_id, feature),
  CONSTRAINT org_features_org_fk FOREIGN KEY (org_id) REFERENCES public.orgs (org_id) ON DELETE CASCADE,
  CONSTRAINT org_features_feature_check CHECK (feature IN ('inbound_nfe'))
);
ALTER TABLE public.org_features ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_features FORCE ROW LEVEL SECURITY;
CREATE TRIGGER touch_updated_at BEFORE INSERT OR UPDATE ON public.org_features
  FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
REVOKE ALL ON public.org_features FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.org_features TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.org_features TO service_role;
CREATE POLICY "org_features: members read" ON public.org_features
  FOR SELECT TO authenticated USING (private.is_member(org_id));

CREATE FUNCTION private.org_has_feature(p_org_id text, p_feature text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.org_features WHERE org_id = p_org_id AND feature = p_feature)
$$;
REVOKE ALL ON FUNCTION private.org_has_feature(text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.set_inbound_nfe_enabled(p_org_id text, p_unit_id text, p_enabled boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT private.org_has_feature(p_org_id, 'inbound_nfe') THEN
    RAISE EXCEPTION 'feature_disabled' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.unit_nfce_settings SET inbound_nfe_enabled = p_enabled
  WHERE org_id = p_org_id AND unit_id = p_unit_id
    AND (NOT p_enabled OR certificate_secret_id IS NOT NULL);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'certificate_missing' USING ERRCODE = 'P0001';
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.authorize_inbound_nfe(p_org_id text, p_unit_id text)
RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.unit_nfce_settings
    WHERE org_id = p_org_id AND unit_id = p_unit_id
      AND inbound_nfe_enabled AND private.org_has_feature(org_id, 'inbound_nfe') AND certificate_secret_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'inbound_nfe_disabled' USING ERRCODE = 'P0001';
  END IF;
  RETURN private.current_uid();
END
$$;

CREATE OR REPLACE FUNCTION public.inbound_dfe_claim(p_org_id text, p_unit_id text, p_cnpj text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_state public.inbound_dfe_state;
  v_blocked_until timestamptz;
BEGIN
  IF p_cnpj IS NULL OR p_cnpj !~ '^[0-9]{14}$' THEN
    RAISE EXCEPTION 'invalid_cnpj' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.unit_nfce_settings
    WHERE org_id = p_org_id AND unit_id = p_unit_id
      AND inbound_nfe_enabled AND private.org_has_feature(org_id, 'inbound_nfe') AND certificate_secret_id IS NOT NULL
  ) THEN
    RETURN jsonb_build_object('status', 'disabled');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('inbound_dfe:' || p_cnpj, 0));
  INSERT INTO public.inbound_dfe_state (org_id, unit_id, cnpj)
  VALUES (p_org_id, p_unit_id, p_cnpj)
  ON CONFLICT (org_id, unit_id) DO UPDATE SET cnpj = EXCLUDED.cnpj
    WHERE public.inbound_dfe_state.cnpj <> EXCLUDED.cnpj;
  SELECT * INTO v_state FROM public.inbound_dfe_state
  WHERE org_id = p_org_id AND unit_id = p_unit_id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.inbound_dfe_state
    WHERE cnpj = p_cnpj AND running_until > now()
  ) THEN
    RETURN jsonb_build_object('status', 'running');
  END IF;
  SELECT max(next_allowed_at) INTO v_blocked_until
  FROM public.inbound_dfe_state WHERE cnpj = p_cnpj;
  IF v_blocked_until > now() THEN
    RETURN jsonb_build_object('status', 'wait', 'next_allowed_at', v_blocked_until);
  END IF;
  UPDATE public.inbound_dfe_state SET running_until = now() + interval '5 minutes'
  WHERE org_id = p_org_id AND unit_id = p_unit_id;
  RETURN jsonb_build_object('status', 'ok', 'ult_nsu', v_state.ult_nsu);
END
$$;

CREATE OR REPLACE FUNCTION public.inbound_auto_manifest_claim(p_org_id text, p_unit_id text)
RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_keys text[];
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.unit_nfce_settings
    WHERE org_id = p_org_id AND unit_id = p_unit_id
      AND inbound_nfe_enabled AND private.org_has_feature(org_id, 'inbound_nfe') AND inbound_nfe_auto_ciencia AND certificate_secret_id IS NOT NULL
  ) THEN
    RETURN '{}';
  END IF;
  WITH picked AS (
    SELECT id FROM public.inbound_fiscal_documents
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND kind = 'summary'
      AND sefaz_situation = 'authorized' AND substr(access_key, 21, 2) = '55'
      AND (manifest_status IN ('none', 'rejected')
        OR (manifest_status = 'pending' AND manifest_requested_at < now() - interval '10 minutes'))
      AND (manifest_status <> 'rejected' OR manifest_requested_at < now() - interval '1 day')
    ORDER BY issued_at NULLS LAST, access_key
    LIMIT 20
    FOR UPDATE SKIP LOCKED
  ), marked AS (
    UPDATE public.inbound_fiscal_documents d SET
      manifest_status = 'pending', manifest_requested_by = 'auto', manifest_requested_at = now()
    FROM picked WHERE d.org_id = p_org_id AND d.id = picked.id
    RETURNING d.access_key
  )
  SELECT coalesce(array_agg(access_key ORDER BY access_key), '{}') INTO v_keys FROM marked;
  RETURN v_keys;
END
$$;

CREATE OR REPLACE FUNCTION private.sweep_inbound_dfe() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_unit record;
  v_url text := private.vault_secret('oilio_functions_url');
  v_token text := private.vault_secret('oilio_dispatch_token');
  v_count integer := 0;
BEGIN
  IF v_url IS NULL OR v_token IS NULL THEN
    RETURN 0;
  END IF;
  FOR v_unit IN
    SELECT s.org_id, s.unit_id
    FROM public.unit_nfce_settings s
    LEFT JOIN public.inbound_dfe_state st ON st.org_id = s.org_id AND st.unit_id = s.unit_id
    WHERE s.inbound_nfe_enabled AND private.org_has_feature(s.org_id, 'inbound_nfe') AND s.certificate_secret_id IS NOT NULL
      AND coalesce(st.next_allowed_at, '-infinity') <= now()
      AND coalesce(st.running_until, '-infinity') <= now()
  LOOP
    PERFORM net.http_post(
      url := v_url || '/functions/v1/nfce',
      headers := jsonb_build_object('Content-Type', 'application/json',
        'x-oilio-dispatch-token', v_token),
      body := jsonb_build_object('action', 'dfe-sync', 'orgId', v_unit.org_id,
        'unitId', v_unit.unit_id),
      timeout_milliseconds := 5000);
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END
$$;
