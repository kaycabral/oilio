-- Hosted projects do not grant service_role on new public objects (the
-- postgres default privileges only cover postgres), while the local stack did,
-- so code running as service_role passed locally and was refused in
-- production. Align local and CI with production by dropping the default, then
-- grant service_role explicitly only what it uses.
--
-- service_role access by table, from the code (Edge Functions, serviceDb() in
-- src/app/api, pg_cron jobs, the private import service):
--   unit_billing: Stripe webhook reads and upserts (SELECT, INSERT, UPDATE).
-- Everything else in this list is reached only through SECURITY DEFINER
-- functions (nfce_*/nfe_*/nfse_*, import_job_*, private.sweep_*) or by the
-- authenticated user under RLS, so service_role gets nothing on it:
--   data_imports, difal_state_rates, fiscal_number_voids, fiscal_recipients,
--   free_quotas, ibge_cities, import_links, member_service_commissions,
--   nfe_events, nfse_documents, org_difal_rates, org_roles,
--   self_booking_blocked, unit_billing_holds, unit_nfe_settings,
--   unit_nfse_settings.

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM service_role;

REVOKE ALL ON
  public.data_imports, public.difal_state_rates, public.fiscal_number_voids,
  public.fiscal_recipients, public.free_quotas, public.ibge_cities,
  public.import_links, public.member_service_commissions, public.nfe_events,
  public.nfse_documents, public.org_difal_rates, public.org_roles,
  public.self_booking_blocked, public.unit_billing, public.unit_billing_holds,
  public.unit_nfe_settings, public.unit_nfse_settings
  FROM service_role;
REVOKE ALL ON SEQUENCE public.self_booking_blocked_id_seq FROM service_role;

GRANT SELECT, INSERT, UPDATE ON public.unit_billing TO service_role;
