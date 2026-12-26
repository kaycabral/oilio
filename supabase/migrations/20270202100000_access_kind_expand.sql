-- Expand step of #585: the derived `role` of memberships, invites and member_funnel_events
-- becomes `access_kind`. Both columns stay in sync until the contract step drops `role`, so the
-- app still in prod during the deploy window keeps reading and writing `role`.

ALTER TABLE public.memberships ADD COLUMN access_kind text;
ALTER TABLE public.invites ADD COLUMN access_kind text;
ALTER TABLE public.member_funnel_events ADD COLUMN access_kind text;

ALTER TABLE public.memberships DISABLE TRIGGER USER;
UPDATE public.memberships SET access_kind = role;
ALTER TABLE public.memberships ENABLE TRIGGER USER;
ALTER TABLE public.invites DISABLE TRIGGER USER;
UPDATE public.invites SET access_kind = role;
ALTER TABLE public.invites ENABLE TRIGGER USER;
UPDATE public.member_funnel_events SET access_kind = role;

ALTER TABLE public.memberships
  ALTER COLUMN access_kind SET NOT NULL,
  ALTER COLUMN role DROP NOT NULL,
  ADD CONSTRAINT memberships_access_kind_check
    CHECK (access_kind = ANY (ARRAY['owner', 'manager', 'member_operator', 'receptionist'])),
  ADD CONSTRAINT memberships_access_kind_matches_role CHECK (access_kind = role);
ALTER TABLE public.invites
  ALTER COLUMN access_kind SET NOT NULL,
  ALTER COLUMN role DROP NOT NULL,
  ADD CONSTRAINT invites_access_kind_check
    CHECK (access_kind = ANY (ARRAY['owner', 'manager', 'member_operator', 'receptionist'])),
  ADD CONSTRAINT invites_access_kind_matches_role CHECK (access_kind = role);
ALTER TABLE public.member_funnel_events
  ADD CONSTRAINT member_funnel_events_access_kind_check
    CHECK (access_kind IS NULL OR access_kind = ANY (ARRAY['owner', 'manager', 'member_operator', 'receptionist'])),
  ADD CONSTRAINT member_funnel_events_access_kind_matches_role
    CHECK (access_kind IS NOT DISTINCT FROM role);

CREATE FUNCTION private.sync_access_kind() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.access_kind := coalesce(NEW.access_kind, NEW.role);
  ELSIF NEW.access_kind IS NOT DISTINCT FROM OLD.access_kind
        AND NEW.role IS DISTINCT FROM OLD.role THEN
    NEW.access_kind := NEW.role;
  END IF;
  NEW.role := NEW.access_kind;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION private.sync_access_kind() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER invites_sync_access_kind BEFORE INSERT OR UPDATE ON public.invites
  FOR EACH ROW EXECUTE FUNCTION private.sync_access_kind();
CREATE TRIGGER member_funnel_events_sync_access_kind BEFORE INSERT OR UPDATE ON public.member_funnel_events
  FOR EACH ROW EXECUTE FUNCTION private.sync_access_kind();

CREATE OR REPLACE FUNCTION private.memberships_sync_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  r public.org_roles;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.access_kind := coalesce(NEW.access_kind, NEW.role);
  ELSIF NEW.access_kind IS NOT DISTINCT FROM OLD.access_kind
        AND NEW.role IS DISTINCT FROM OLD.role THEN
    NEW.access_kind := NEW.role;
  END IF;
  IF NEW.user_id = private.owner_uid(NEW.org_id) THEN
    NEW.access_kind := 'owner';
    NEW.role := 'owner';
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
  NEW.role := NEW.access_kind;
  RETURN NEW;
END
$function$;

CREATE OR REPLACE FUNCTION private.ensure_member_operation(org text, mem public.memberships) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF mem.access_kind = 'owner' OR mem.status <> 'active'
     OR NOT coalesce((mem.permissions ->> 'canHaveAgenda')::boolean, false) THEN
    RETURN;
  END IF;
  INSERT INTO public.member_operations (org_id, id, user_id, member_id, default_commission, unit_ids, catalog_service_ids, tax_identity, created_at, updated_at)
  SELECT org, gen_random_uuid()::text, mem.user_id, mem.id, NULL, '[]'::jsonb, '[]'::jsonb, NULL, now(), now()
  WHERE NOT EXISTS (
    SELECT 1 FROM public.member_operations mo WHERE mo.org_id = org AND mo.user_id = mem.user_id);
END
$$;
REVOKE ALL ON FUNCTION private.ensure_member_operation(text, public.memberships) FROM PUBLIC, anon, authenticated;

DROP FUNCTION public.accept_invite(text, text, text);
CREATE FUNCTION public.accept_invite(p_org_id text, p_invite_id text, p_token text)
 RETURNS TABLE(outcome text, role text, access_kind text)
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
    RETURN QUERY SELECT 'not_found'::text, NULL::text, NULL::text;
    RETURN;
  END IF;
  IF inv.token_hash <> encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') THEN
    RETURN QUERY SELECT 'invalid_token'::text, NULL::text, NULL::text;
    RETURN;
  END IF;
  IF inv.status <> 'pending' THEN
    RETURN QUERY SELECT 'used'::text, NULL::text, NULL::text;
    RETURN;
  END IF;
  IF inv.expires_at < now() THEN
    UPDATE public.invites SET status = 'expired', updated_at = now()
    WHERE org_id = p_org_id AND id = p_invite_id;
    RETURN QUERY SELECT 'expired'::text, NULL::text, NULL::text;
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
  RETURN QUERY SELECT 'accepted'::text, joined.access_kind, joined.access_kind;
END
$function$

;
REVOKE ALL ON FUNCTION public.accept_invite(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_invite(text, text, text) TO authenticated, service_role;

DROP FUNCTION public.invite_preview(text, text, text);
CREATE FUNCTION public.invite_preview(p_org_id text, p_invite_id text, p_token text)
 RETURNS TABLE(outcome text, role text, access_kind text, org_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  inv public.invites;
BEGIN
  SELECT * INTO inv FROM public.invites i WHERE i.org_id = p_org_id AND i.id = p_invite_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::text, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;
  IF inv.token_hash <> encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') THEN
    RETURN QUERY SELECT 'invalid_token'::text, NULL::text, NULL::text, NULL::text;
    RETURN;
  END IF;
  RETURN QUERY
  SELECT CASE
           WHEN inv.status <> 'pending' THEN 'used'
           WHEN inv.expires_at < now() THEN 'expired'
           ELSE 'pending'
         END,
         inv.access_kind,
         inv.access_kind,
         (SELECT o.name FROM public.orgs o WHERE o.org_id = p_org_id);
END
$function$

;
REVOKE ALL ON FUNCTION public.invite_preview(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.invite_preview(text, text, text) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.assign_member_role(p_org_id text, p_membership_id text, p_role_id text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  target public.memberships;
BEGIN
  PERFORM private.assert_can_manage_roles(p_org_id);
  SELECT * INTO target FROM public.memberships WHERE org_id = p_org_id AND id = p_membership_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'membership_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF target.user_id = private.owner_uid(p_org_id) THEN
    RAISE EXCEPTION 'cannot_change_owner' USING ERRCODE = 'P0001';
  END IF;
  IF target.user_id = private.current_uid() THEN
    RAISE EXCEPTION 'cannot_change_own_role' USING ERRCODE = 'P0001';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.org_roles r WHERE r.org_id = p_org_id AND r.id = p_role_id) THEN
    RAISE EXCEPTION 'role_not_found' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.memberships SET role_id = p_role_id, updated_at = now()
  WHERE org_id = p_org_id AND id = p_membership_id
  RETURNING * INTO target;
  PERFORM private.ensure_member_operation(p_org_id, target);
  RETURN target.access_kind;
END
$function$

;

CREATE OR REPLACE FUNCTION public.delete_org_role(p_org_id text, p_role_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  base text;
BEGIN
  PERFORM private.assert_can_manage_roles(p_org_id);
  SELECT r.base_key INTO base FROM public.org_roles r WHERE r.org_id = p_org_id AND r.id = p_role_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'role_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF base IS NOT NULL THEN
    RAISE EXCEPTION 'default_role_undeletable' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.memberships m
             WHERE m.org_id = p_org_id AND m.role_id = p_role_id AND m.status <> 'revoked') THEN
    RAISE EXCEPTION 'role_in_use' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.memberships SET role_id = access_kind
  WHERE org_id = p_org_id AND role_id = p_role_id;
  DELETE FROM public.org_roles WHERE org_id = p_org_id AND id = p_role_id;
END
$function$

;

CREATE OR REPLACE FUNCTION public.create_org(p_name text, p_slug text, p_vertical text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  caller text := private.current_uid();
  new_org text := gen_random_uuid()::text;
  candidate text;
  attempt int;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('onboarding:' || caller));

  IF EXISTS (
    SELECT 1 FROM public.memberships m
    JOIN public.orgs o ON o.org_id = m.org_id AND o.owner_user_id = m.user_id
    WHERE m.user_id = caller AND m.status = 'active'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.memberships m
    JOIN public.orgs o ON o.org_id = m.org_id AND o.owner_user_id = m.user_id
    WHERE m.user_id = caller AND m.status = 'active' AND private.org_has_paid_unit(m.org_id)
  ) THEN
    RAISE EXCEPTION 'second_org_requires_paid_plan' USING ERRCODE = 'P0001';
  END IF;

  FOR attempt IN 1..20 LOOP
    candidate := CASE WHEN attempt = 1 THEN p_slug ELSE p_slug || '-' || attempt END;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.orgs o WHERE o.slug = candidate);
    candidate := NULL;
  END LOOP;
  IF candidate IS NULL THEN
    RAISE EXCEPTION 'slug_unavailable' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at)
  VALUES (new_org, new_org, btrim(p_name), candidate, p_vertical, caller,
          '{"logoUrl":null,"bannerUrl":null,"description":null}'::jsonb, now(), now());

  INSERT INTO public.memberships (org_id, id, user_id, access_kind, status, invited_by, joined_at, permissions, updated_at)
  VALUES (new_org, new_org || '_' || caller, caller, 'owner', 'active', NULL, now(),
          private.default_permissions('owner'), now());

  UPDATE public.users SET current_org_id = new_org, updated_at = now() WHERE uid = caller;
  RETURN new_org;
END
$function$

;
