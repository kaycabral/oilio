-- Cancelling an NFC-e is single flight: nfce_begin_cancel locks the document
-- and marks the attempt, so a second request while one is with SEFAZ (90s)
-- is refused instead of sending a second event. A rejection frees it now
-- (nfce_abort_cancel); a lost answer frees it when the 90s pass, and the next
-- attempt recovers the cancellation from the protocol query.
ALTER TABLE public.fiscal_documents ADD COLUMN cancel_started_at timestamptz;

CREATE OR REPLACE FUNCTION public.nfce_begin_cancel(p_org_id text, p_document_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_document public.fiscal_documents;
BEGIN
  IF NOT private.can(p_org_id, 'canCharge') THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_document FROM public.fiscal_documents
  WHERE org_id = p_org_id AND id = p_document_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.can_access_unit(p_org_id, v_document.unit_id) THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF v_document.status <> 'authorized' THEN
    RAISE EXCEPTION 'document_not_authorized' USING ERRCODE = 'P0001';
  END IF;
  IF v_document.cancel_started_at > now() - interval '90 seconds' THEN
    RAISE EXCEPTION 'cancel_in_progress' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.fiscal_documents SET cancel_started_at = now()
  WHERE org_id = p_org_id AND id = p_document_id;
  RETURN jsonb_build_object('documentId', v_document.id, 'unitId', v_document.unit_id,
    'environment', v_document.environment, 'accessKey', v_document.access_key,
    'protocol', v_document.protocol,
    'state', (SELECT u.address ->> 'state' FROM public.units u
      WHERE u.org_id = p_org_id AND u.id = v_document.unit_id));
END;
$$;

CREATE FUNCTION public.nfce_abort_cancel(p_org_id text, p_document_id text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.fiscal_documents SET cancel_started_at = NULL
  WHERE org_id = p_org_id AND id = p_document_id AND status = 'authorized';
$$;

REVOKE ALL ON FUNCTION public.nfce_abort_cancel(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.nfce_abort_cancel(text, text) TO service_role;
