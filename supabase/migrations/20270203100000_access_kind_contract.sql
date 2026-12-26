-- Contract step of #585: drops the legacy role columns now that the app reads and writes access_kind.

DROP TRIGGER invites_sync_access_kind ON public.invites;
DROP TRIGGER member_funnel_events_sync_access_kind ON public.member_funnel_events;
DROP FUNCTION private.sync_access_kind();

ALTER TABLE public.memberships
  DROP CONSTRAINT memberships_owner_all_units,
  DROP CONSTRAINT memberships_role_id_presence,
  ADD CONSTRAINT memberships_owner_all_units CHECK (access_kind <> 'owner' OR access_unit_ids IS NULL),
  ADD CONSTRAINT memberships_role_id_presence CHECK ((access_kind = 'owner') = (role_id IS NULL));

CREATE OR REPLACE FUNCTION private.memberships_sync_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  r public.org_roles;
BEGIN
  IF NEW.user_id = private.owner_uid(NEW.org_id) THEN
    NEW.access_kind := 'owner';
    NEW.role_id := NULL;
    RETURN NEW;
  END IF;
  IF NEW.access_kind = 'owner' THEN
    RAISE EXCEPTION 'owner_role_reserved' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.access_kind IS DISTINCT FROM OLD.access_kind
     AND NEW.role_id IS NOT DISTINCT FROM OLD.role_id THEN
    NEW.role_id := NEW.access_kind;
  END IF;
  IF NEW.role_id IS NULL THEN
    NEW.role_id := NEW.access_kind;
  END IF;
  SELECT * INTO r FROM public.org_roles WHERE org_id = NEW.org_id AND id = NEW.role_id;
  IF FOUND THEN
    NEW.permissions := r.permissions;
    NEW.access_kind := private.role_kind(r.permissions);
  END IF;
  RETURN NEW;
END
$function$;

ALTER TABLE public.memberships DROP COLUMN role;
ALTER TABLE public.invites DROP COLUMN role;
ALTER TABLE public.member_funnel_events DROP COLUMN role;

DROP FUNCTION public.accept_invite(text, text, text);
CREATE FUNCTION public.accept_invite(p_org_id text, p_invite_id text, p_token text)
 RETURNS TABLE(outcome text, access_kind text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  caller text := private.current_uid();
  inv public.invites;
  joined public.memberships;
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

  INSERT INTO public.memberships AS m (org_id, id, user_id, access_kind, role_id, status, access_unit_ids, invited_by, joined_at, permissions, updated_at)
  VALUES (p_org_id, p_org_id || '_' || caller, caller, inv.access_kind, coalesce(inv.role_id, inv.access_kind), 'active',
          CASE WHEN inv.unit_id IS NULL THEN NULL ELSE jsonb_build_array(inv.unit_id) END,
          inv.invited_by, now(), private.default_permissions(inv.access_kind), now())
  ON CONFLICT (org_id, id) DO UPDATE
    SET access_kind = excluded.access_kind, role_id = excluded.role_id, status = 'active',
        access_unit_ids = excluded.access_unit_ids,
        invited_by = excluded.invited_by, joined_at = excluded.joined_at,
        permissions = excluded.permissions, updated_at = excluded.updated_at
    WHERE m.status <> 'active';

  SELECT * INTO joined FROM public.memberships m WHERE m.org_id = p_org_id AND m.id = p_org_id || '_' || caller;

  IF coalesce((joined.permissions ->> 'canHaveAgenda')::boolean, false) AND NOT EXISTS (
    SELECT 1 FROM public.member_operations mo WHERE mo.org_id = p_org_id AND mo.user_id = caller
  ) THEN
    INSERT INTO public.member_operations (org_id, id, user_id, member_id, default_commission, unit_ids, catalog_service_ids, tax_identity, created_at, updated_at)
    VALUES (p_org_id, gen_random_uuid()::text, caller, p_org_id || '_' || caller, NULL,
            CASE WHEN inv.unit_id IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(inv.unit_id) END,
            CASE WHEN inv.unit_id IS NULL THEN '[]'::jsonb ELSE coalesce((
              SELECT jsonb_agg(ci.id ORDER BY ci.id) FROM public.catalog_items ci
              WHERE ci.org_id = p_org_id AND ci.kind = 'service' AND ci.active
                AND ci.archived_at IS NULL AND ci.unit_id = inv.unit_id), '[]'::jsonb) END,
            NULL, now(), now());
  END IF;

  UPDATE public.invites SET status = 'accepted', accepted_by_uid = caller, accepted_at = now(), updated_at = now()
  WHERE org_id = p_org_id AND id = p_invite_id;

  UPDATE public.users u SET mobile = inv.mobile, updated_at = now()
  WHERE u.uid = caller AND u.mobile IS NULL AND inv.mobile IS NOT NULL;
  UPDATE public.users u SET display_name = btrim(inv.invitee_name), updated_at = now()
  WHERE u.uid = caller AND inv.invitee_name IS NOT NULL
    AND char_length(btrim(coalesce(u.display_name, ''))) = 0;
  UPDATE public.users u SET completion_completed = true, updated_at = now()
  WHERE u.uid = caller AND NOT u.completion_completed AND u.anonymized_at IS NULL;

  UPDATE public.users SET current_org_id = p_org_id, updated_at = now() WHERE uid = caller;
  RETURN QUERY SELECT 'accepted'::text, joined.access_kind;
END
$function$

;
REVOKE ALL ON FUNCTION public.accept_invite(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_invite(text, text, text) TO authenticated, service_role;

DROP FUNCTION public.invite_preview(text, text, text);
CREATE FUNCTION public.invite_preview(p_org_id text, p_invite_id text, p_token text)
 RETURNS TABLE(outcome text, access_kind text, org_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  inv public.invites;
BEGIN
  SELECT * INTO inv FROM public.invites i WHERE i.org_id = p_org_id AND i.id = p_invite_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::text, NULL::text;
    RETURN;
  END IF;
  IF inv.token_hash <> encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') THEN
    RETURN QUERY SELECT 'invalid_token'::text, NULL::text, NULL::text;
    RETURN;
  END IF;
  RETURN QUERY
  SELECT CASE
           WHEN inv.status <> 'pending' THEN 'used'
           WHEN inv.expires_at < now() THEN 'expired'
           ELSE 'pending'
         END,
         inv.access_kind,
         (SELECT o.name FROM public.orgs o WHERE o.org_id = p_org_id);
END
$function$

;
REVOKE ALL ON FUNCTION public.invite_preview(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invite_preview(text, text, text) TO anon, authenticated, service_role;
