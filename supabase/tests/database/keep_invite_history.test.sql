-- Closed invites keep their delivery data as history (20270201100000_keep_invite_history.sql).
BEGIN;
SELECT plan(3);

INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
  ('kih-owner', 'o@t', 'Owner', true, false, now(), now());
INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at) VALUES
  ('kih-org', 'kih-org', 'Org', 'kih-org', 'barbershop', 'kih-owner', '{}', now(), now());
INSERT INTO public.invites (org_id, id, access_kind, token_hash, expires_at, status, invited_by, mobile, invitee_name, created_at, updated_at) VALUES
  ('kih-org', 'inv-revoke', 'receptionist', 'h1', now() + interval '1 day', 'pending', 'kih-owner', '5511999990001', 'Ana', now(), now()),
  ('kih-org', 'inv-expire', 'receptionist', 'h2', now() + interval '1 day', 'pending', 'kih-owner', '5511999990002', 'Bia', now(), now());

UPDATE public.invites SET status = 'revoked' WHERE id = 'inv-revoke';
UPDATE public.invites SET status = 'expired' WHERE id = 'inv-expire';

SELECT results_eq($$ SELECT mobile, invitee_name FROM public.invites WHERE id = 'inv-revoke' $$,
  $$ VALUES ('5511999990001'::text, 'Ana'::text) $$, 'a revoked invite keeps the WhatsApp and the name');
SELECT results_eq($$ SELECT mobile, invitee_name FROM public.invites WHERE id = 'inv-expire' $$,
  $$ VALUES ('5511999990002'::text, 'Bia'::text) $$, 'an expired invite keeps the WhatsApp and the name');
SELECT hasnt_trigger('public', 'invites', 'invites_erase_closed_pii', 'no trigger erases invite PII on close');

SELECT * FROM finish();
ROLLBACK;
