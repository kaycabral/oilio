-- A1 certificate expiry reminders (20270111100000_certificate_expiry_reminders.sql):
-- one notification per threshold (30/7/1 days) per certificate, idempotent,
-- missed days caught up by the smallest threshold reached, renewals start over.
BEGIN;
SELECT plan(11);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at)
  VALUES ('owner-ce', 'o@ce', 'Owner', true, true, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at)
  VALUES ('org-ce', 'org-ce', 'Org', 'org-ce', 'barbershop', 'owner-ce', '{}', now(), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at)
  VALUES
  ('org-ce', 'u-ce', 'u', 'u-ce', 'America/Sao_Paulo', 'appointment', 'informal',
    '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', true, now(), now()),
  ('org-ce', 'u-ce2', 'u2', 'u-ce2', 'America/Sao_Paulo', 'appointment', 'informal',
    '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', true, now(), now());
INSERT INTO public.unit_nfce_settings (org_id, unit_id, certificate_not_after)
  VALUES ('org-ce', 'u-ce', '2027-03-31 15:00:00+00'), ('org-ce', 'u-ce2', NULL);

CREATE TEMP VIEW ce AS
  SELECT payload->>'threshold' AS threshold, payload->>'daysLeft' AS days_left
  FROM public.notifications WHERE org_id = 'org-ce' AND type = 'certificate_expiring';

SELECT is(private.generate_certificate_expiry_notifications('2027-02-28 12:00:00+00'), 0,
  'nothing more than 30 days out');
SELECT is(private.generate_certificate_expiry_notifications('2027-03-01 12:00:00+00'), 1,
  '30 days out: the first reminder');
SELECT is(private.generate_certificate_expiry_notifications('2027-03-02 12:00:00+00'), 0,
  'the 30-day reminder is sent once');
SELECT is(private.generate_certificate_expiry_notifications('2027-03-25 12:00:00+00'), 1,
  'a missed 7-day run is caught up');
SELECT results_eq($$ SELECT threshold, days_left FROM ce WHERE threshold = '7' $$,
  $$ VALUES ('7', '6') $$, 'the caught-up reminder is the 7-day one');
SELECT is(private.generate_certificate_expiry_notifications('2027-03-30 12:00:00+00'), 1,
  '1 day out: the last reminder');
SELECT is(private.generate_certificate_expiry_notifications('2027-03-30 20:00:00+00'), 0,
  'running twice the same day does nothing');
SELECT is(private.generate_certificate_expiry_notifications('2027-04-01 12:00:00+00'), 0,
  'an expired certificate gets no reminder');

UPDATE public.unit_nfce_settings SET certificate_not_after = '2028-03-31 15:00:00+00' WHERE unit_id = 'u-ce';
SELECT is(private.generate_certificate_expiry_notifications('2028-03-01 12:00:00+00'), 1,
  'a renewed certificate starts over');

SELECT is((SELECT count(*)::int FROM cron.job WHERE jobname = 'certificate-expiry-reminders' AND schedule = '0 11 * * *'), 1,
  'the reminders run daily');
SELECT ok(NOT has_function_privilege('authenticated', 'private.generate_certificate_expiry_notifications(timestamptz)', 'EXECUTE'),
  'users cannot run the generator');

SELECT * FROM finish();
ROLLBACK;
