-- 20270101400000 granted only SELECT on these to service_role; the local stack
-- had full DML by default privileges, so production still differed. Same
-- grant as every other public table.

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.unit_nfce_settings, public.fiscal_documents, public.nfe_documents
  TO service_role;
