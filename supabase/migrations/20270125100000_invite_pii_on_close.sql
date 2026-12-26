-- #206 (fase 2): convite revogado ou expirado não precisa mais do canal de
-- entrega. O WhatsApp e o nome do convidado (PII) são zerados no banco no
-- momento em que o convite sai de `pending` sem ser aceito, qualquer que seja
-- o caminho da escrita.

CREATE OR REPLACE FUNCTION private.invites_erase_closed_pii() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.status IN ('revoked', 'expired') THEN
    NEW.mobile := NULL;
    NEW.invitee_name := NULL;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.invites_erase_closed_pii() FROM PUBLIC;

CREATE TRIGGER invites_erase_closed_pii
BEFORE INSERT OR UPDATE OF status, mobile, invitee_name ON public.invites
FOR EACH ROW EXECUTE FUNCTION private.invites_erase_closed_pii();
