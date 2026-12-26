-- Revoked or expired invites keep no PII (20270125100000_invite_pii_on_close.sql).
BEGIN;
SELECT plan(4);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('pii-owner', 'o@t', 'Owner', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('pii-org', 'pii-org', 'Org', 'pii-org', 'barbershop', 'pii-owner', '{}', now(), now());
INSERT INTO public.invites (org_id, id, role, token_hash, expires_at, status, invited_by, mobile, invitee_name, created_at, updated_at) VALUES
  ('pii-org', 'inv-revoke', 'receptionist', 'h1', now() + interval '1 day', 'pending', 'pii-owner', '5511999990001', 'Ana', now(), now()),
  ('pii-org', 'inv-expire', 'receptionist', 'h2', now() + interval '1 day', 'pending', 'pii-owner', '5511999990002', 'Bia', now(), now()),
  ('pii-org', 'inv-keep', 'receptionist', 'h3', now() + interval '1 day', 'pending', 'pii-owner', '5511999990003', 'Cid', now(), now());

UPDATE public.invites SET status = 'revoked' WHERE id = 'inv-revoke';
UPDATE public.invites SET status = 'expired' WHERE id = 'inv-expire';

SELECT results_eq($$ SELECT mobile, invitee_name FROM public.invites WHERE id = 'inv-revoke' $$,
  $$ VALUES (NULL::text, NULL::text) $$, 'revoking erases the WhatsApp and the name');
SELECT results_eq($$ SELECT mobile, invitee_name FROM public.invites WHERE id = 'inv-expire' $$,
  $$ VALUES (NULL::text, NULL::text) $$, 'expiring erases the WhatsApp and the name');
SELECT results_eq($$ SELECT mobile, invitee_name FROM public.invites WHERE id = 'inv-keep' $$,
  $$ VALUES ('5511999990003'::text, 'Cid'::text) $$, 'a pending invite keeps its delivery data');

UPDATE public.invites SET mobile = '5511999990009' WHERE id = 'inv-revoke';
SELECT is((SELECT mobile FROM public.invites WHERE id = 'inv-revoke'), NULL,
  'a closed invite cannot get PII back');

SELECT * FROM finish();
ROLLBACK;
