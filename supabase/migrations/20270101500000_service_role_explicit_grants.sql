-- Hosted projects do not grant service_role on new public objects (the
-- postgres default privileges only cover postgres), while the local stack did,
-- so code running as service_role passed locally and was refused in
-- production. Align local and CI with production by dropping the default, and
-- grant service_role explicitly on the tables created since then.
--
-- service_role is the admin key: it bypasses RLS and every older public table
-- already grants it full DML in production. Production code needs only
-- unit_billing (Stripe webhook upsert); the rest is reached through SECURITY
-- DEFINER functions (nfce_*/nfe_*/nfse_*, import_job_*, private.sweep_*), but
-- the local seed and its reset, and the E2E fixtures, read, write and clean
-- every table as service_role. Same grant as the older tables, then.

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.data_imports, public.difal_state_rates, public.fiscal_number_voids,
  public.fiscal_recipients, public.free_quotas, public.ibge_cities,
  public.import_links, public.member_service_commissions, public.nfe_events,
  public.nfse_documents, public.org_difal_rates, public.org_roles,
  public.self_booking_blocked, public.unit_billing, public.unit_billing_holds,
  public.unit_nfe_settings, public.unit_nfse_settings
  TO service_role;
GRANT USAGE ON SEQUENCE public.self_booking_blocked_id_seq TO service_role;
