-- The Edge Functions read these tables with the service role. Local stacks
-- grant that by default privileges; hosted projects created later do not, so
-- the reads came back empty in production (no SELECT) and the NFC-e registry
-- fell back to homologation. The grants are explicit now, and the environment
-- the functions use comes from private.fiscal_config through a service-only RPC.

GRANT SELECT ON public.unit_nfce_settings, public.fiscal_documents, public.nfe_documents
  TO service_role;

CREATE FUNCTION public.fiscal_environment()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$ SELECT private.fiscal_environment() $$;
REVOKE ALL ON FUNCTION public.fiscal_environment() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fiscal_environment() TO service_role;
