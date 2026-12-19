-- Scans of the lead QR printed on the NFC-e DANFE
-- (oilio.com.br/n/<slug>?d=<fiscal document id>), recorded by the lead-qr
-- Edge Function before it opens the WhatsApp chat. Attribution only: the
-- issuing org/unit/document, utm-style source/medium/campaign, a coarse device
-- class and the time. Nothing about the consumer (no IP, no User-Agent).
-- Only the service role reads or writes; erasing an org deletes its scans.
CREATE TABLE public.lead_qr_scans (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  store text NOT NULL,
  org_id text,
  unit_id text,
  document_id text,
  source text NOT NULL DEFAULT 'nfce',
  medium text NOT NULL DEFAULT 'qr',
  campaign text NOT NULL DEFAULT 'danfe',
  device text NOT NULL,
  scanned_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lead_qr_scans_store CHECK (store ~ '^[a-z0-9-]{1,64}$'),
  CONSTRAINT lead_qr_scans_source CHECK (source ~ '^[a-z0-9_-]{1,32}$'),
  CONSTRAINT lead_qr_scans_medium CHECK (medium ~ '^[a-z0-9_-]{1,32}$'),
  CONSTRAINT lead_qr_scans_campaign CHECK (campaign ~ '^[a-z0-9_-]{1,32}$'),
  CONSTRAINT lead_qr_scans_device CHECK (device IN ('mobile', 'desktop', 'other')),
  CONSTRAINT lead_qr_scans_document_needs_org CHECK (document_id IS NULL OR org_id IS NOT NULL)
);

CREATE INDEX lead_qr_scans_store_time ON public.lead_qr_scans (store, scanned_at);
CREATE INDEX lead_qr_scans_org_time ON public.lead_qr_scans (org_id, scanned_at) WHERE org_id IS NOT NULL;

ALTER TABLE public.lead_qr_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_qr_scans FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_qr_scans FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lead_qr_scans TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.lead_qr_scans_id_seq TO service_role;

-- Records one scan and answers the store's display name (NULL when the slug
-- matches no live org). The document reference counts only when it is a
-- fiscal document of that org; otherwise it is dropped.
CREATE FUNCTION public.record_lead_qr_scan(
  p_store text,
  p_document_id text,
  p_source text,
  p_medium text,
  p_campaign text,
  p_device text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_org_id text;
  v_name text;
  v_unit_id text;
  v_document_id text;
BEGIN
  SELECT o.org_id, o.name INTO v_org_id, v_name
  FROM public.orgs o
  WHERE o.slug = p_store AND o.erased_at IS NULL
  ORDER BY o.created_at
  LIMIT 1;

  IF v_org_id IS NOT NULL AND p_document_id IS NOT NULL THEN
    SELECT d.id, d.unit_id INTO v_document_id, v_unit_id
    FROM public.fiscal_documents d
    WHERE d.id = p_document_id AND d.org_id = v_org_id;
  END IF;

  INSERT INTO public.lead_qr_scans (store, org_id, unit_id, document_id, source, medium, campaign, device)
  VALUES (p_store, v_org_id, v_unit_id, v_document_id,
    coalesce(p_source, 'nfce'), coalesce(p_medium, 'qr'), coalesce(p_campaign, 'danfe'), p_device);

  RETURN nullif(btrim(v_name), '');
END;
$$;

REVOKE ALL ON FUNCTION public.record_lead_qr_scan(text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_lead_qr_scan(text, text, text, text, text, text) TO service_role;

CREATE FUNCTION private.erase_lead_qr_scans() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.lead_qr_scans WHERE org_id = OLD.org_id;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION private.erase_lead_qr_scans() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER orgs_erase_lead_qr_scans
  AFTER UPDATE OF erased_at ON public.orgs
  FOR EACH ROW WHEN (OLD.erased_at IS NULL AND NEW.erased_at IS NOT NULL)
  EXECUTE FUNCTION private.erase_lead_qr_scans();

CREATE TRIGGER orgs_delete_lead_qr_scans
  AFTER DELETE ON public.orgs
  FOR EACH ROW
  EXECUTE FUNCTION private.erase_lead_qr_scans();
