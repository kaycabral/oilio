-- Team members join without filling a profile: accepting an invite keeps
-- what the login brought (name, email, photo), takes the name and WhatsApp
-- the inviter typed when the login has none, and completes the profile; birth date and anything missing are edited
-- later in settings. The customer sign-up form still requires WhatsApp and
-- birth date: that rule lives in the form, not in the table.

ALTER TABLE public.users DROP CONSTRAINT users_completed_profile_complete;

-- The inviter names the person: an email-code login brings no name.
ALTER TABLE public.invites ADD COLUMN invitee_name text;
ALTER TABLE public.invites ADD CONSTRAINT invites_invitee_name_nonempty
  CHECK (invitee_name IS NULL OR char_length(btrim(invitee_name)) > 0);

CREATE OR REPLACE FUNCTION public.accept_invite(p_org_id text, p_invite_id text, p_token text)
RETURNS TABLE (outcome text, role text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  caller text := private.current_uid();
  inv public.invites;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO inv FROM public.invites i
  WHERE i.org_id = p_org_id AND i.id = p_invite_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::text;
    RETURN;
  END IF;
  IF inv.token_hash <> encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') THEN
    RETURN QUERY SELECT 'invalid_token'::text, NULL::text;
    RETURN;
  END IF;
  IF inv.status <> 'pending' THEN
    RETURN QUERY SELECT 'used'::text, NULL::text;
    RETURN;
  END IF;
  IF inv.expires_at < now() THEN
    UPDATE public.invites SET status = 'expired', updated_at = now()
    WHERE org_id = p_org_id AND id = p_invite_id;
    RETURN QUERY SELECT 'expired'::text, NULL::text;
    RETURN;
  END IF;

  INSERT INTO public.memberships AS m (org_id, id, user_id, role, status, rls_unit_scope, invited_by, joined_at, permissions, updated_at)
  VALUES (p_org_id, p_org_id || '_' || caller, caller, inv.role, 'active', NULL, inv.invited_by, now(),
          private.default_permissions(inv.role), now())
  ON CONFLICT (org_id, id) DO UPDATE
    SET role = excluded.role, status = 'active', invited_by = excluded.invited_by,
        joined_at = excluded.joined_at, permissions = excluded.permissions, updated_at = excluded.updated_at
    WHERE m.status <> 'active';

  IF inv.role = 'member_operator' AND NOT EXISTS (
    SELECT 1 FROM public.member_operations mo WHERE mo.org_id = p_org_id AND mo.user_id = caller
  ) THEN
    INSERT INTO public.member_operations (org_id, id, user_id, member_id, default_commission, unit_ids, catalog_service_ids, tax_identity, created_at, updated_at)
    VALUES (p_org_id, gen_random_uuid()::text, caller, p_org_id || '_' || caller, NULL, '[]', '[]', NULL, now(), now());
  END IF;

  UPDATE public.invites SET status = 'accepted', accepted_by_uid = caller, accepted_at = now(), updated_at = now()
  WHERE org_id = p_org_id AND id = p_invite_id;

  UPDATE public.users u SET mobile = inv.mobile, updated_at = now()
  WHERE u.uid = caller AND u.mobile IS NULL AND inv.mobile IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.users o
      WHERE o.mobile = inv.mobile AND o.claimed_at IS NOT NULL AND o.uid <> caller
    );
  UPDATE public.users u SET display_name = btrim(inv.invitee_name), updated_at = now()
  WHERE u.uid = caller AND inv.invitee_name IS NOT NULL
    AND char_length(btrim(coalesce(u.display_name, ''))) = 0;
  UPDATE public.users u SET completion_completed = true, updated_at = now()
  WHERE u.uid = caller AND NOT u.completion_completed AND u.anonymized_at IS NULL;

  UPDATE public.users SET current_org_id = p_org_id, updated_at = now() WHERE uid = caller;
  RETURN QUERY SELECT 'accepted'::text, inv.role;
END
$$;
