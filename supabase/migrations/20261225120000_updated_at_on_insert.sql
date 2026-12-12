-- updated_at is stamped by the database on INSERT too (follow-up of #386): every
-- table gets a default and the touch trigger covers both writes, so the app
-- never sends the column and the hour always comes from the database clock.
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
      'ALTER TABLE public.%I ALTER COLUMN updated_at SET DEFAULT date_trunc(''milliseconds'', now())',
      t
    );
    EXECUTE format('DROP TRIGGER touch_updated_at ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER touch_updated_at BEFORE INSERT OR UPDATE ON public.%I '
      'FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at()',
      t
    );
  END LOOP;
END;
$$;
