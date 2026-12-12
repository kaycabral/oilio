-- Every table with updated_at gets it stamped by the database when a write
-- forgets to: the POS catalog sync (and any incremental reader) trusts
-- updated_at, so a function, data fix or service that changes a row without
-- bumping it would leave open clients with stale data. A write that sets
-- updated_at itself keeps its value: optimistic versions (#374) stay exact.
CREATE FUNCTION private.touch_updated_at() RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  t text;
BEGIN
  FOR t IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables tb
      ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND c.column_name = 'updated_at'
      AND tb.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format(
      'CREATE TRIGGER touch_updated_at BEFORE UPDATE ON public.%I '
      'FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at()',
      t
    );
  END LOOP;
END;
$$;
