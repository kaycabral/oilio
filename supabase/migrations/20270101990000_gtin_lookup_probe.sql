-- Probe of the SEFAZ GTIN registry (CCG, NT 2022.001): asks the nfce function,
-- with the dispatch token already kept in Vault, to look up to 20 GTINs with the
-- org's NFC-e certificate. Read-only validation run from the CLI; the answer is
-- read from net._http_response by the returned request id. Nothing is stored.

CREATE FUNCTION private.probe_gtin_lookup(p_org_id text, p_gtins text[]) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_url text := private.vault_secret('oilio_functions_url');
  v_token text := private.vault_secret('oilio_dispatch_token');
BEGIN
  IF p_org_id IS NULL OR p_gtins IS NULL OR cardinality(p_gtins) NOT BETWEEN 1 AND 20 THEN
    RAISE EXCEPTION 'between 1 and 20 GTINs' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_gtins) g WHERE g !~ '^([0-9]{8}|[0-9]{12,14})$') THEN
    RAISE EXCEPTION 'malformed GTIN' USING ERRCODE = '22023';
  END IF;
  IF v_url IS NULL OR v_token IS NULL OR v_token = '' THEN
    RETURN NULL;
  END IF;
  RETURN net.http_post(
    url := v_url || '/functions/v1/nfce',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-oilio-dispatch-token', v_token),
    body := jsonb_build_object('action', 'gtin-lookup', 'orgId', p_org_id, 'gtins', to_jsonb(p_gtins)),
    timeout_milliseconds := 150000);
END
$$;

REVOKE ALL ON FUNCTION private.probe_gtin_lookup(text, text[]) FROM PUBLIC, anon, authenticated, service_role;
