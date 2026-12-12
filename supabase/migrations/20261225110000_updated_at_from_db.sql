-- updated_at comes only from the database clock (#386): every UPDATE stamps it,
-- whatever the write sent, truncated to milliseconds so the value the app reads
-- (JavaScript dates) compares equal in optimistic version checks.
CREATE OR REPLACE FUNCTION private.touch_updated_at() RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := date_trunc('milliseconds', now());
  RETURN NEW;
END;
$$;
