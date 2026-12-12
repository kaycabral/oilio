-- touch_updated_at (20261225100000..20261225120000): every INSERT and UPDATE
-- gets updated_at from the database clock in milliseconds, even when the write
-- sent one, and every table with the column has the trigger.
BEGIN;
SELECT plan(6);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at)
VALUES ('touch-u', 't@t', 'Touch', true, false, now(), '2020-01-01T00:00:00Z');

UPDATE public.users SET display_name = 'Touched' WHERE uid = 'touch-u';
SELECT ok(
  (SELECT updated_at > '2020-01-02T00:00:00Z' FROM public.users WHERE uid = 'touch-u'),
  'a write that forgets updated_at gets it stamped'
);

UPDATE public.users SET display_name = 'Versioned', updated_at = '2021-06-01T00:00:00Z' WHERE uid = 'touch-u';
SELECT ok(
  (SELECT updated_at > '2021-06-02T00:00:00Z' FROM public.users WHERE uid = 'touch-u'),
  'an explicit updated_at is replaced by the database clock'
);

SELECT is(
  (SELECT updated_at FROM public.users WHERE uid = 'touch-u'),
  (SELECT date_trunc('milliseconds', updated_at) FROM public.users WHERE uid = 'touch-u'),
  'the stamp has millisecond precision, as the app reads it'
);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at)
VALUES ('touch-i', 'i@t', 'Insert', true, false, now(), '2020-01-01T00:00:00Z');
SELECT ok(
  (SELECT updated_at > '2020-01-02T00:00:00Z' FROM public.users WHERE uid = 'touch-i'),
  'an INSERT gets updated_at from the database clock, even when one is sent'
);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at)
VALUES ('touch-d', 'd@t', 'Default', true, false, now());
SELECT isnt(
  (SELECT updated_at FROM public.users WHERE uid = 'touch-d'),
  NULL,
  'an INSERT without updated_at is accepted and stamped'
);

SELECT is_empty(
  $$SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables tb
      ON tb.table_schema = c.table_schema AND tb.table_name = c.table_name
    WHERE c.table_schema = 'public' AND c.column_name = 'updated_at' AND tb.table_type = 'BASE TABLE'
      AND NOT EXISTS (
        SELECT 1 FROM pg_trigger tg
        WHERE tg.tgrelid = format('public.%I', c.table_name)::regclass
          AND tg.tgname = 'touch_updated_at'
          AND (tg.tgtype & 4) <> 0 AND (tg.tgtype & 16) <> 0
      )$$,
  'every public table with updated_at has the touch trigger on INSERT and UPDATE'
);

SELECT * FROM finish();
ROLLBACK;
