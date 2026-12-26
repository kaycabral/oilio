-- Revoked or expired invites keep the WhatsApp and the invitee name as history; PII is still
-- erased when the org is anonymized.

DROP TRIGGER invites_erase_closed_pii ON public.invites;
DROP FUNCTION private.invites_erase_closed_pii();
