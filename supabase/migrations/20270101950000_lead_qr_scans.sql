-- Scans of the lead QR printed on the NFC-e DANFE (oilio.com.br/n/<slug>),
-- recorded by the lead-qr Edge Function before it opens the WhatsApp chat.
-- No PII: the store slug, the time and a coarse device class only (never the
-- IP nor the User-Agent). Only the service role reads or writes.
CREATE TABLE public.lead_qr_scans (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  store text NOT NULL,
  device text NOT NULL,
  scanned_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lead_qr_scans_store CHECK (store ~ '^[a-z0-9-]{1,64}$'),
  CONSTRAINT lead_qr_scans_device CHECK (device IN ('mobile', 'desktop', 'other'))
);

CREATE INDEX lead_qr_scans_store_time ON public.lead_qr_scans (store, scanned_at);

ALTER TABLE public.lead_qr_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_qr_scans FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_qr_scans FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lead_qr_scans TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.lead_qr_scans_id_seq TO service_role;
