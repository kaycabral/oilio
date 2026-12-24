-- Notas de compra: NF-e addressed to a unit's CNPJ, downloaded from the
-- Ambiente Nacional distribution service (NFeDistribuicaoDFe, distDFeInt 1.01)
-- by the nfce function with the unit's own certificate.
--
-- The service blocks a CNPJ for one hour (cStat 656) when asked too often, so
-- every query goes through a claim here first: the unit's switch
-- (inbound_nfe_enabled, off by default), the hour of wait after the queue is
-- drained, and a lease that keeps two runs for the same CNPJ from overlapping.
-- Ciência da Operação (event 210210) is part of the feature: after each sync the
-- function registers it for new summaries, so the full XMLs come with the next
-- pass. inbound_nfe_auto_ciencia (internal, on by default) holds it off per unit.

ALTER TABLE public.unit_nfce_settings
  ADD COLUMN inbound_nfe_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN inbound_nfe_auto_ciencia boolean NOT NULL DEFAULT true;
GRANT SELECT (inbound_nfe_enabled, inbound_nfe_auto_ciencia) ON public.unit_nfce_settings TO authenticated;

CREATE TABLE public.inbound_dfe_state (
  org_id text NOT NULL,
  unit_id text NOT NULL,
  cnpj text NOT NULL,
  ult_nsu text NOT NULL DEFAULT '000000000000000',
  max_nsu text NOT NULL DEFAULT '000000000000000',
  next_allowed_at timestamptz NOT NULL DEFAULT '-infinity',
  running_until timestamptz,
  last_cstat integer,
  last_message text,
  last_error text,
  last_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inbound_dfe_state_pkey PRIMARY KEY (org_id, unit_id),
  CONSTRAINT inbound_dfe_state_unit_fk FOREIGN KEY (org_id, unit_id)
    REFERENCES public.units (org_id, id) ON DELETE CASCADE,
  CONSTRAINT inbound_dfe_state_cnpj_format CHECK (cnpj ~ '^[0-9]{14}$'),
  CONSTRAINT inbound_dfe_state_nsu_format CHECK (ult_nsu ~ '^[0-9]{15}$' AND max_nsu ~ '^[0-9]{15}$')
);
CREATE INDEX inbound_dfe_state_cnpj_idx ON public.inbound_dfe_state (cnpj);

CREATE TABLE public.inbound_fiscal_documents (
  org_id text NOT NULL,
  id text NOT NULL DEFAULT gen_random_uuid()::text,
  unit_id text NOT NULL,
  access_key text NOT NULL,
  nsu text NOT NULL,
  kind text NOT NULL,
  issuer_cnpj text,
  issuer_name text NOT NULL DEFAULT '',
  issued_at timestamptz,
  total_cents bigint NOT NULL DEFAULT 0,
  sefaz_situation text NOT NULL DEFAULT 'authorized',
  protocol text,
  manifest_status text NOT NULL DEFAULT 'none',
  manifest_requested_by text,
  manifest_requested_at timestamptz,
  manifest_protocol text,
  manifest_registered_at timestamptz,
  manifest_code integer,
  manifest_message text,
  xml_gzip bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inbound_fiscal_documents_pkey PRIMARY KEY (org_id, id),
  CONSTRAINT inbound_fiscal_documents_key_unique UNIQUE (org_id, access_key),
  CONSTRAINT inbound_fiscal_documents_unit_fk FOREIGN KEY (org_id, unit_id)
    REFERENCES public.units (org_id, id) ON DELETE CASCADE,
  CONSTRAINT inbound_fiscal_documents_key_format CHECK (access_key ~ '^[0-9]{44}$'),
  CONSTRAINT inbound_fiscal_documents_nsu_format CHECK (nsu ~ '^[0-9]{15}$'),
  CONSTRAINT inbound_fiscal_documents_kind_check CHECK (kind IN ('summary', 'full')),
  CONSTRAINT inbound_fiscal_documents_situation_check
    CHECK (sefaz_situation IN ('authorized', 'denied', 'cancelled')),
  CONSTRAINT inbound_fiscal_documents_manifest_check
    CHECK (manifest_status IN ('none', 'pending', 'registered', 'rejected')),
  CONSTRAINT inbound_fiscal_documents_manifest_registered CHECK (
    manifest_status <> 'registered' OR manifest_registered_at IS NOT NULL),
  CONSTRAINT inbound_fiscal_documents_manifest_requested CHECK (
    manifest_status = 'none' OR (manifest_requested_by IS NOT NULL AND manifest_requested_at IS NOT NULL)),
  CONSTRAINT inbound_fiscal_documents_xml_size CHECK (octet_length(xml_gzip) <= 1048576)
);
CREATE INDEX inbound_fiscal_documents_unit_idx
  ON public.inbound_fiscal_documents (org_id, unit_id, issued_at DESC);

CREATE TABLE public.inbound_fiscal_document_items (
  org_id text NOT NULL,
  document_id text NOT NULL,
  line integer NOT NULL,
  supplier_code text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  gtin text,
  ncm text,
  cest text,
  cfop text,
  unit text NOT NULL DEFAULT '',
  quantity numeric(15, 4) NOT NULL DEFAULT 0,
  unit_value numeric(21, 10) NOT NULL DEFAULT 0,
  total_cents bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inbound_fiscal_document_items_pkey PRIMARY KEY (org_id, document_id, line),
  CONSTRAINT inbound_fiscal_document_items_document_fk FOREIGN KEY (org_id, document_id)
    REFERENCES public.inbound_fiscal_documents (org_id, id) ON DELETE CASCADE,
  CONSTRAINT inbound_fiscal_document_items_line_range CHECK (line BETWEEN 1 AND 990),
  CONSTRAINT inbound_fiscal_document_items_gtin_format
    CHECK (gtin IS NULL OR gtin ~ '^([0-9]{8}|[0-9]{12,14})$'),
  CONSTRAINT inbound_fiscal_document_items_ncm_format CHECK (ncm IS NULL OR ncm ~ '^[0-9]{2,8}$'),
  CONSTRAINT inbound_fiscal_document_items_cest_format CHECK (cest IS NULL OR cest ~ '^[0-9]{7}$'),
  CONSTRAINT inbound_fiscal_document_items_cfop_format CHECK (cfop IS NULL OR cfop ~ '^[0-9]{4}$')
);

CREATE TABLE public.inbound_fiscal_events (
  org_id text NOT NULL,
  unit_id text NOT NULL,
  access_key text NOT NULL,
  event_type text NOT NULL,
  sequence integer NOT NULL,
  nsu text NOT NULL,
  description text,
  protocol text,
  registered_at timestamptz,
  xml_gzip bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT inbound_fiscal_events_pkey PRIMARY KEY (org_id, access_key, event_type, sequence),
  CONSTRAINT inbound_fiscal_events_unit_fk FOREIGN KEY (org_id, unit_id)
    REFERENCES public.units (org_id, id) ON DELETE CASCADE,
  CONSTRAINT inbound_fiscal_events_key_format CHECK (access_key ~ '^[0-9]{44}$'),
  CONSTRAINT inbound_fiscal_events_type_format CHECK (event_type ~ '^[0-9]{6}$'),
  CONSTRAINT inbound_fiscal_events_xml_size CHECK (octet_length(xml_gzip) <= 1048576)
);

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['inbound_dfe_state', 'inbound_fiscal_documents',
    'inbound_fiscal_document_items', 'inbound_fiscal_events']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN updated_at SET DEFAULT date_trunc(''milliseconds'', now())', t);
    EXECUTE format('CREATE TRIGGER touch_updated_at BEFORE INSERT OR UPDATE ON public.%I '
      'FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at()', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO service_role', t);
  END LOOP;
END
$$;

GRANT SELECT (org_id, unit_id, ult_nsu, max_nsu, next_allowed_at, running_until, last_cstat,
  last_message, last_synced_at, updated_at)
  ON public.inbound_dfe_state TO authenticated;
GRANT SELECT (org_id, id, unit_id, access_key, nsu, kind, issuer_cnpj, issuer_name, issued_at,
  total_cents, sefaz_situation, protocol, manifest_status, manifest_requested_by,
  manifest_requested_at, manifest_protocol, manifest_registered_at, manifest_code,
  manifest_message, created_at, updated_at)
  ON public.inbound_fiscal_documents TO authenticated;
GRANT SELECT ON public.inbound_fiscal_document_items TO authenticated;
GRANT SELECT (org_id, unit_id, access_key, event_type, sequence, nsu, description, protocol,
  registered_at, created_at)
  ON public.inbound_fiscal_events TO authenticated;

CREATE POLICY "inbound_dfe_state: catalog managers read" ON public.inbound_dfe_state
  FOR SELECT TO authenticated
  USING (private.can(org_id, 'canManageCatalog') AND private.can_access_unit(org_id, unit_id));
CREATE POLICY "inbound_fiscal_documents: catalog managers read" ON public.inbound_fiscal_documents
  FOR SELECT TO authenticated
  USING (private.can(org_id, 'canManageCatalog') AND private.can_access_unit(org_id, unit_id));
CREATE POLICY "inbound_fiscal_document_items: catalog managers read"
  ON public.inbound_fiscal_document_items
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.inbound_fiscal_documents d
    WHERE d.org_id = inbound_fiscal_document_items.org_id
      AND d.id = inbound_fiscal_document_items.document_id
      AND private.can(d.org_id, 'canManageCatalog')
      AND private.can_access_unit(d.org_id, d.unit_id)));
CREATE POLICY "inbound_fiscal_events: catalog managers read" ON public.inbound_fiscal_events
  FOR SELECT TO authenticated
  USING (private.can(org_id, 'canManageCatalog') AND private.can_access_unit(org_id, unit_id));

-- Owner or manager switches the download of a unit's purchase invoices on or off.
CREATE FUNCTION public.set_inbound_nfe_enabled(p_org_id text, p_unit_id text, p_enabled boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  UPDATE public.unit_nfce_settings SET inbound_nfe_enabled = p_enabled
  WHERE org_id = p_org_id AND unit_id = p_unit_id
    AND (NOT p_enabled OR certificate_secret_id IS NOT NULL);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'certificate_missing' USING ERRCODE = 'P0001';
  END IF;
END
$$;

-- Checks that the signed-in user may ask for a sync or a manifestation of the
-- unit (owner or manager, unit in scope, switch on, certificate stored).
CREATE FUNCTION public.authorize_inbound_nfe(p_org_id text, p_unit_id text)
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
      AND inbound_nfe_enabled AND certificate_secret_id IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'inbound_nfe_disabled' USING ERRCODE = 'P0001';
  END IF;
  RETURN private.current_uid();
END
$$;

-- Service role: takes the right to query the distribution service for the
-- unit's CNPJ. Answers {status: ok, ult_nsu} with a 5-minute lease, or why not:
-- disabled, wait (next_allowed_at in the future, for this CNPJ in any unit) or
-- running (another run holds the lease).
CREATE FUNCTION public.inbound_dfe_claim(p_org_id text, p_unit_id text, p_cnpj text)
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
      AND inbound_nfe_enabled AND certificate_secret_id IS NOT NULL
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

-- Service role: records one answer of the distribution service. p_wait sets
-- the hour of wait (queue drained, nothing found or blocked); p_done releases
-- the lease.
CREATE FUNCTION public.inbound_dfe_progress(p_org_id text, p_unit_id text, p_ult_nsu text,
  p_max_nsu text, p_cstat integer, p_message text, p_error text, p_wait boolean, p_done boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_cnpj text;
BEGIN
  UPDATE public.inbound_dfe_state SET
    ult_nsu = CASE WHEN p_ult_nsu ~ '^[0-9]{15}$' AND p_ult_nsu > ult_nsu THEN p_ult_nsu ELSE ult_nsu END,
    max_nsu = CASE WHEN p_max_nsu ~ '^[0-9]{15}$' THEN p_max_nsu ELSE max_nsu END,
    last_cstat = coalesce(p_cstat, last_cstat),
    last_message = coalesce(left(p_message, 500), last_message),
    last_error = left(p_error, 500),
    last_synced_at = now(),
    next_allowed_at = CASE WHEN p_wait THEN now() + interval '1 hour' ELSE next_allowed_at END,
    running_until = CASE WHEN p_done THEN NULL ELSE now() + interval '5 minutes' END
  WHERE org_id = p_org_id AND unit_id = p_unit_id
  RETURNING cnpj INTO v_cnpj;
  IF p_wait AND v_cnpj IS NOT NULL THEN
    UPDATE public.inbound_dfe_state SET next_allowed_at = now() + interval '1 hour'
    WHERE cnpj = v_cnpj AND next_allowed_at < now() + interval '1 hour';
  END IF;
END
$$;

-- Service role: stores the documents of one answer. Each entry of p_documents:
-- {kind: summary|full|event, nsu, access_key, xml_gzip (base64), issuer_cnpj,
-- issuer_name, issued_at, total_cents, situation (1|2|3), protocol, items[],
-- event_type, sequence, description, registered_at}. A full document replaces
-- the summary of the same key and never goes back to a summary; a cancellation
-- event (110111) marks the document cancelled.
CREATE FUNCTION public.inbound_dfe_store(p_org_id text, p_unit_id text, p_documents jsonb)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_doc jsonb;
  v_item jsonb;
  v_id text;
  v_count integer := 0;
  v_situation text;
BEGIN
  FOR v_doc IN SELECT value FROM jsonb_array_elements(coalesce(p_documents, '[]'::jsonb)) LOOP
    IF v_doc->>'kind' = 'event' THEN
      INSERT INTO public.inbound_fiscal_events (org_id, unit_id, access_key, event_type, sequence,
        nsu, description, protocol, registered_at, xml_gzip)
      VALUES (p_org_id, p_unit_id, v_doc->>'access_key', v_doc->>'event_type',
        coalesce((v_doc->>'sequence')::integer, 1), v_doc->>'nsu', v_doc->>'description',
        v_doc->>'protocol', (v_doc->>'registered_at')::timestamptz,
        decode(v_doc->>'xml_gzip', 'base64'))
      ON CONFLICT (org_id, access_key, event_type, sequence) DO NOTHING;
      IF v_doc->>'event_type' = '110111' THEN
        UPDATE public.inbound_fiscal_documents SET sefaz_situation = 'cancelled'
        WHERE org_id = p_org_id AND access_key = v_doc->>'access_key';
      END IF;
      v_count := v_count + 1;
      CONTINUE;
    END IF;
    IF v_doc->>'kind' NOT IN ('summary', 'full') THEN
      CONTINUE;
    END IF;
    v_situation := CASE v_doc->>'situation' WHEN '2' THEN 'denied' WHEN '3' THEN 'cancelled'
      ELSE 'authorized' END;
    INSERT INTO public.inbound_fiscal_documents AS d (org_id, unit_id, access_key, nsu, kind,
      issuer_cnpj, issuer_name, issued_at, total_cents, sefaz_situation, protocol, xml_gzip)
    VALUES (p_org_id, p_unit_id, v_doc->>'access_key', v_doc->>'nsu', v_doc->>'kind',
      nullif(v_doc->>'issuer_cnpj', ''), coalesce(v_doc->>'issuer_name', ''),
      (nullif(v_doc->>'issued_at', ''))::timestamptz, coalesce((v_doc->>'total_cents')::bigint, 0),
      v_situation, nullif(v_doc->>'protocol', ''), decode(v_doc->>'xml_gzip', 'base64'))
    ON CONFLICT (org_id, access_key) DO UPDATE SET
      nsu = EXCLUDED.nsu,
      kind = EXCLUDED.kind,
      issuer_cnpj = coalesce(EXCLUDED.issuer_cnpj, d.issuer_cnpj),
      issuer_name = CASE WHEN EXCLUDED.issuer_name <> '' THEN EXCLUDED.issuer_name ELSE d.issuer_name END,
      issued_at = coalesce(EXCLUDED.issued_at, d.issued_at),
      total_cents = EXCLUDED.total_cents,
      sefaz_situation = CASE WHEN d.sefaz_situation = 'cancelled' THEN 'cancelled'
        ELSE EXCLUDED.sefaz_situation END,
      protocol = coalesce(EXCLUDED.protocol, d.protocol),
      xml_gzip = EXCLUDED.xml_gzip
    WHERE d.kind = 'summary' OR EXCLUDED.kind = 'full'
    RETURNING id INTO v_id;
    IF v_id IS NOT NULL AND v_doc->>'kind' = 'full' THEN
      DELETE FROM public.inbound_fiscal_document_items WHERE org_id = p_org_id AND document_id = v_id;
      FOR v_item IN SELECT value FROM jsonb_array_elements(coalesce(v_doc->'items', '[]'::jsonb)) LOOP
        INSERT INTO public.inbound_fiscal_document_items (org_id, document_id, line, supplier_code,
          description, gtin, ncm, cest, cfop, unit, quantity, unit_value, total_cents)
        VALUES (p_org_id, v_id, (v_item->>'line')::integer, coalesce(v_item->>'code', ''),
          coalesce(v_item->>'description', ''),
          CASE WHEN v_item->>'gtin' ~ '^([0-9]{8}|[0-9]{12,14})$' THEN v_item->>'gtin' END,
          CASE WHEN v_item->>'ncm' ~ '^[0-9]{2,8}$' THEN v_item->>'ncm' END,
          CASE WHEN v_item->>'cest' ~ '^[0-9]{7}$' THEN v_item->>'cest' END,
          CASE WHEN v_item->>'cfop' ~ '^[0-9]{4}$' THEN v_item->>'cfop' END,
          coalesce(v_item->>'unit', ''), coalesce((v_item->>'quantity')::numeric, 0),
          coalesce((v_item->>'unit_value')::numeric, 0),
          coalesce((v_item->>'total_cents')::bigint, 0));
      END LOOP;
    END IF;
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END
$$;

-- Service role: records the answer for each key: {access_key, status
-- (registered|duplicate|rejected), code, message, protocol, registered_at}.
-- A duplicate (573) means the event already exists at SEFAZ: registered.
CREATE FUNCTION public.inbound_manifest_finish(p_org_id text, p_results jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_result jsonb;
  v_registered boolean;
BEGIN
  FOR v_result IN SELECT value FROM jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) LOOP
    v_registered := v_result->>'status' IN ('registered', 'duplicate');
    UPDATE public.inbound_fiscal_documents SET
      manifest_status = CASE WHEN v_registered THEN 'registered' ELSE 'rejected' END,
      manifest_code = (v_result->>'code')::integer,
      manifest_message = left(v_result->>'message', 500),
      manifest_protocol = CASE WHEN v_registered THEN nullif(v_result->>'protocol', '') END,
      manifest_registered_at = CASE WHEN v_registered
        THEN coalesce((nullif(v_result->>'registered_at', ''))::timestamptz, now()) END
    WHERE org_id = p_org_id AND access_key = v_result->>'access_key'
      AND manifest_status = 'pending';
  END LOOP;
END
$$;

-- Service role: with inbound_nfe_auto_ciencia on (the default), takes up to 20 authorized
-- NF-e summaries of the unit without ciência, marks them pending as asked by
-- 'auto' and returns their keys; a pending key older than 10 minutes (lost
-- answer) is taken again. Empty while either switch is off.
CREATE FUNCTION public.inbound_auto_manifest_claim(p_org_id text, p_unit_id text)
RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_keys text[];
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.unit_nfce_settings
    WHERE org_id = p_org_id AND unit_id = p_unit_id
      AND inbound_nfe_enabled AND inbound_nfe_auto_ciencia AND certificate_secret_id IS NOT NULL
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

-- Service role: keys of the unit whose ciência is registered, oldest first.
CREATE FUNCTION public.inbound_manifested_keys(p_org_id text, p_unit_id text)
RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(array_agg(access_key ORDER BY manifest_registered_at, access_key), '{}')
  FROM public.inbound_fiscal_documents
  WHERE org_id = p_org_id AND unit_id = p_unit_id AND manifest_status = 'registered'
$$;

-- Hourly: wakes the nfce function for each unit with the switch on, a
-- certificate and the wait over. Nothing runs while no unit opts in.
CREATE FUNCTION private.sweep_inbound_dfe() RETURNS integer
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
    WHERE s.inbound_nfe_enabled AND s.certificate_secret_id IS NOT NULL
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

SELECT cron.schedule('inbound-dfe-sync', '17 * * * *', $$ SELECT private.sweep_inbound_dfe() $$);

REVOKE ALL ON FUNCTION public.set_inbound_nfe_enabled(text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.authorize_inbound_nfe(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_inbound_nfe_enabled(text, text, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.authorize_inbound_nfe(text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.inbound_dfe_claim(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inbound_dfe_progress(text, text, text, text, integer, text, text, boolean, boolean)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inbound_dfe_store(text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inbound_manifest_finish(text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inbound_manifested_keys(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.inbound_auto_manifest_claim(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inbound_auto_manifest_claim(text, text) TO service_role;
REVOKE ALL ON FUNCTION private.sweep_inbound_dfe() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inbound_dfe_claim(text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.inbound_dfe_progress(text, text, text, text, integer, text, text, boolean, boolean)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.inbound_dfe_store(text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.inbound_manifest_finish(text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.inbound_manifested_keys(text, text) TO service_role;
