-- One NFC-e attempt in flight per document. Two issue requests for the same
-- sale (double click, two devices) reserve the same pending document; only
-- the first to record its attempt sends it, the other gets issue_in_progress
-- until the first is answered or 90 seconds pass. A recorded attempt is also
-- queued for the recovery sweep, so an authorization whose answer never
-- reached the database is still found by the status query.
ALTER TABLE public.fiscal_documents ADD COLUMN attempt_started_at timestamptz;

CREATE FUNCTION private.nfce_single_flight() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status <> 'pending' THEN
    NEW.attempt_started_at := NULL;
    RETURN NEW;
  END IF;
  IF NEW.access_key IS NOT NULL AND NEW.access_key IS DISTINCT FROM OLD.access_key THEN
    IF OLD.status = 'pending' AND OLD.attempt_started_at > now() - interval '90 seconds' THEN
      RAISE EXCEPTION 'issue_in_progress' USING ERRCODE = 'P0001';
    END IF;
    NEW.attempt_started_at := now();
    NEW.next_retry_at := coalesce(NEW.next_retry_at, now() + interval '3 minutes');
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER fiscal_documents_single_flight
  BEFORE UPDATE ON public.fiscal_documents
  FOR EACH ROW EXECUTE FUNCTION private.nfce_single_flight();
