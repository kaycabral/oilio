-- Who switched the deployment's fiscal environment, and when. The row is only
-- writable by the database owner (one-off SQL on go-live), so the audit records
-- the Postgres role and the time of the change.

ALTER TABLE private.fiscal_config
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN updated_by text NOT NULL DEFAULT session_user;

CREATE FUNCTION private.stamp_fiscal_config()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := session_user;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION private.stamp_fiscal_config() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER stamp_fiscal_config BEFORE UPDATE ON private.fiscal_config
  FOR EACH ROW EXECUTE FUNCTION private.stamp_fiscal_config();
