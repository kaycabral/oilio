-- One notification per event (20261221120500_notifications_unique_event.sql):
-- the same (org, unit, type, event_key) cannot be stored twice, and an insert
-- that loses the race does nothing.
BEGIN;
SELECT plan(3);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at)
  VALUES ('owner-nu', 'o@nu', 'Owner', true, true, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at)
  VALUES ('org-nu', 'org-nu', 'Org', 'org-nu', 'barbershop', 'owner-nu', '{}', now(), now());
INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at)
  VALUES ('org-nu', 'u-nu', 'u', 'u-nu', 'America/Sao_Paulo', 'appointment', 'informal',
    '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', true, now(), now());

INSERT INTO public.notifications (org_id, id, unit_id, type, source, event_key, payload, created_at, updated_at)
  VALUES ('org-nu', 'n1', 'u-nu', 'subscription_expiring_tomorrow', 'cron', 'sub-1', '{}', now(), now());

SELECT throws_ok($$ INSERT INTO public.notifications (org_id, id, unit_id, type, source, event_key, payload, created_at, updated_at)
  VALUES ('org-nu', 'n2', 'u-nu', 'subscription_expiring_tomorrow', 'cron', 'sub-1', '{}', now(), now()) $$,
  '23505', NULL, 'the same event cannot be notified twice');
SELECT is_empty($$ INSERT INTO public.notifications (org_id, id, unit_id, type, source, event_key, payload, created_at, updated_at)
  VALUES ('org-nu', 'n3', 'u-nu', 'subscription_expiring_tomorrow', 'cron', 'sub-1', '{}', now(), now())
  ON CONFLICT (org_id, event_key, type, unit_id) DO NOTHING RETURNING id $$,
  'an insert that loses the race does nothing');
SELECT lives_ok($$ INSERT INTO public.notifications (org_id, id, unit_id, type, source, event_key, payload, created_at, updated_at)
  VALUES ('org-nu', 'n4', 'u-nu', 'subscription_expired', 'cron', 'sub-1', '{}', now(), now()) $$,
  'another kind of event on the same key is its own notification');

SELECT * FROM finish();
ROLLBACK;
