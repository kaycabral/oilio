-- A sale is documented by one model only: once it has an authorized NF-e of
-- sale, no NFC-e may be reserved for it, and once it has an authorized (or
-- contingency) NFC-e, no sale NF-e may be reserved. Enforced on the document
-- tables so every path that reserves or revives a document (nfce_reserve,
-- nfe_reserve, retries of rejected documents) is covered.

CREATE FUNCTION private.nfce_guard_other_model()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'pending' AND EXISTS (
    SELECT 1 FROM public.nfe_documents d
    WHERE d.org_id = NEW.org_id AND d.order_id = NEW.order_id
      AND d.purpose = 'sale' AND d.status = 'authorized'
  ) THEN
    RAISE EXCEPTION 'nfe_already_issued' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION private.nfe_guard_other_model()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'pending' AND NEW.purpose = 'sale' AND EXISTS (
    SELECT 1 FROM public.fiscal_documents d
    WHERE d.org_id = NEW.org_id AND d.order_id = NEW.order_id
      AND d.status IN ('authorized', 'contingency')
  ) THEN
    RAISE EXCEPTION 'nfce_already_issued' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.nfce_guard_other_model() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.nfe_guard_other_model() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER fiscal_documents_one_model_per_sale
  BEFORE INSERT OR UPDATE OF status ON public.fiscal_documents
  FOR EACH ROW EXECUTE FUNCTION private.nfce_guard_other_model();

CREATE TRIGGER nfe_documents_one_model_per_sale
  BEFORE INSERT OR UPDATE OF status ON public.nfe_documents
  FOR EACH ROW EXECUTE FUNCTION private.nfe_guard_other_model();
