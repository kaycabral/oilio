-- Full XML in the same run: after the automatic ciência, the sync downloads
-- the nfeProc of each key by consChNFe instead of waiting for the next pass.

-- Service role: keys of the unit with ciência registered that are still
-- summaries (the full XML not downloaded yet), oldest ciência first.
CREATE FUNCTION public.inbound_pending_full_keys(p_org_id text, p_unit_id text, p_limit integer)
RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(array_agg(access_key ORDER BY manifest_registered_at, access_key), '{}')
  FROM (
    SELECT access_key, manifest_registered_at FROM public.inbound_fiscal_documents
    WHERE org_id = p_org_id AND unit_id = p_unit_id AND kind = 'summary'
      AND manifest_status = 'registered' AND sefaz_situation = 'authorized'
    ORDER BY manifest_registered_at, access_key
    LIMIT least(greatest(p_limit, 0), 50)
  ) pending
$$;

REVOKE ALL ON FUNCTION public.inbound_pending_full_keys(text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.inbound_pending_full_keys(text, text, integer) TO service_role;
