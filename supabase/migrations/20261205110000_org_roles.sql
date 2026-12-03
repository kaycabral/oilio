-- Roles per org ("Cargos e permissões"): the three defaults (Gerente,
-- Recepção, Profissional) plus custom roles, each a named set of the
-- membership permission flags. memberships.role_id points at the role;
-- memberships.permissions stays as a cache synced by trigger, so every
-- private.can() policy keeps working unchanged. memberships.role keeps the
-- owner and becomes the coarse kind derived from the role's flags:
-- canManageOperators -> manager, else canHaveAgenda -> member_operator,
-- else receptionist.

CREATE FUNCTION private.permission_keys() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT ARRAY['canHaveAgenda', 'canManageOwnAgenda', 'canCreateAppointment', 'canCancelAppointment',
               'canManageCustomers', 'canManageOperators', 'canManageCatalog', 'canViewFinancials',
               'canManagePlans', 'canManageSubscriptions', 'canManageBilling', 'canBeBooked',
               'canEarnCommission']
$$;

CREATE FUNCTION private.normalize_permissions(p jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT jsonb_object_agg(k, coalesce(
    CASE WHEN jsonb_typeof(p -> k) = 'boolean' THEN (p ->> k)::boolean END, false))
  FROM unnest(private.permission_keys()) AS k
$$;

CREATE FUNCTION private.role_kind(p jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN coalesce((p ->> 'canManageOperators')::boolean, false) THEN 'manager'
    WHEN coalesce((p ->> 'canHaveAgenda')::boolean, false) THEN 'member_operator'
    ELSE 'receptionist'
  END
$$;

CREATE FUNCTION private.default_role_name(base text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE base WHEN 'manager' THEN 'Gerente' WHEN 'receptionist' THEN 'Recepção' ELSE 'Profissional' END
$$;

CREATE FUNCTION private.default_role_description(base text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE base
    WHEN 'manager' THEN 'Faz tudo o que o dono faz, menos excluir a conta ou a empresa.'
    WHEN 'receptionist' THEN 'Agenda e cancela atendimentos e gerencia clientes — sem acesso a finanças.'
    ELSE 'Tem agenda própria e gerencia os próprios atendimentos.'
  END
$$;

CREATE TABLE public.org_roles (
  org_id text NOT NULL REFERENCES public.orgs (org_id) ON DELETE CASCADE,
  id text NOT NULL,
  name text NOT NULL,
  description text,
  base_key text,
  permissions jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, id),
  CONSTRAINT org_roles_name_length CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  CONSTRAINT org_roles_description_length CHECK (description IS NULL OR char_length(description) <= 200),
  CONSTRAINT org_roles_base_key_check CHECK (base_key IN ('manager', 'receptionist', 'member_operator')),
  CONSTRAINT org_roles_default_id CHECK (base_key IS NULL OR id = base_key),
  CONSTRAINT org_roles_permissions_object CHECK (jsonb_typeof(permissions) = 'object')
);
CREATE UNIQUE INDEX org_roles_org_name_key ON public.org_roles (org_id, lower(btrim(name)));

CREATE FUNCTION private.org_roles_normalize() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.name := btrim(NEW.name);
  NEW.description := nullif(btrim(coalesce(NEW.description, '')), '');
  NEW.permissions := private.normalize_permissions(NEW.permissions);
  IF TG_OP = 'UPDATE' THEN
    NEW.base_key := OLD.base_key;
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER org_roles_normalize BEFORE INSERT OR UPDATE ON public.org_roles
  FOR EACH ROW EXECUTE FUNCTION private.org_roles_normalize();

CREATE FUNCTION private.seed_default_roles(org text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.org_roles (org_id, id, name, description, base_key, permissions)
  SELECT org, b, private.default_role_name(b), private.default_role_description(b), b,
         private.default_permissions(b)
  FROM unnest(ARRAY['manager', 'receptionist', 'member_operator']) AS b
  ON CONFLICT (org_id, id) DO NOTHING
$$;
REVOKE ALL ON FUNCTION private.seed_default_roles(text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.orgs_seed_roles() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.seed_default_roles(NEW.org_id);
  RETURN NULL;
END
$$;
CREATE TRIGGER orgs_seed_roles AFTER INSERT ON public.orgs
  FOR EACH ROW EXECUTE FUNCTION private.orgs_seed_roles();

SELECT private.seed_default_roles(o.org_id) FROM public.orgs o;

ALTER TABLE public.memberships ADD COLUMN role_id text;
ALTER TABLE public.invites ADD COLUMN role_id text;

-- Members whose flags differ from their role's defaults keep them: one
-- custom role per distinct set in the org.
WITH custom AS (
  SELECT m.org_id, m.role, private.normalize_permissions(m.permissions) AS perms,
         row_number() OVER (PARTITION BY m.org_id, m.role ORDER BY private.normalize_permissions(m.permissions)::text) AS n
  FROM public.memberships m
  WHERE m.role <> 'owner'
    AND private.normalize_permissions(m.permissions) <> private.default_permissions(m.role)
  GROUP BY m.org_id, m.role, private.normalize_permissions(m.permissions)
)
INSERT INTO public.org_roles (org_id, id, name, description, base_key, permissions)
SELECT c.org_id, gen_random_uuid()::text,
       private.default_role_name(c.role) || ' personalizado' || CASE WHEN c.n > 1 THEN ' ' || c.n ELSE '' END,
       NULL, NULL, c.perms
FROM custom c;

UPDATE public.memberships m
SET role_id = coalesce(
  (SELECT r.id FROM public.org_roles r
   WHERE r.org_id = m.org_id AND r.base_key IS NULL
     AND r.permissions = private.normalize_permissions(m.permissions)
     AND r.name LIKE private.default_role_name(m.role) || ' personalizado%'
   LIMIT 1),
  m.role)
WHERE m.role <> 'owner';

ALTER TABLE public.memberships
  ADD CONSTRAINT memberships_role_id_fk FOREIGN KEY (org_id, role_id) REFERENCES public.org_roles (org_id, id),
  ADD CONSTRAINT memberships_role_id_presence CHECK ((role = 'owner') = (role_id IS NULL));
ALTER TABLE public.invites
  ADD CONSTRAINT invites_role_id_fk FOREIGN KEY (org_id, role_id) REFERENCES public.org_roles (org_id, id)
    ON DELETE SET NULL (role_id);
CREATE INDEX memberships_org_role_id_idx ON public.memberships (org_id, role_id);
CREATE INDEX invites_org_role_id_idx ON public.invites (org_id, role_id);

-- The role is the source of the member's flags and kind. A legacy write
-- that only changes `role` moves the member to that kind's default role.
CREATE FUNCTION private.memberships_sync_role() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  r public.org_roles;
BEGIN
  IF NEW.role = 'owner' THEN
    NEW.role_id := NULL;
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.role IS DISTINCT FROM OLD.role
     AND NEW.role_id IS NOT DISTINCT FROM OLD.role_id THEN
    NEW.role_id := NEW.role;
  END IF;
  IF NEW.role_id IS NULL THEN
    NEW.role_id := NEW.role;
  END IF;
  SELECT * INTO r FROM public.org_roles WHERE org_id = NEW.org_id AND id = NEW.role_id;
  IF FOUND THEN
    NEW.permissions := r.permissions;
    NEW.role := private.role_kind(r.permissions);
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER memberships_sync_role BEFORE INSERT OR UPDATE ON public.memberships
  FOR EACH ROW EXECUTE FUNCTION private.memberships_sync_role();

CREATE FUNCTION private.ensure_member_operation(org text, mem public.memberships) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF mem.role = 'owner' OR mem.status <> 'active'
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

CREATE FUNCTION private.org_roles_propagate() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  m public.memberships;
BEGIN
  IF NEW.permissions IS NOT DISTINCT FROM OLD.permissions THEN
    RETURN NULL;
  END IF;
  FOR m IN
    UPDATE public.memberships SET updated_at = now()
    WHERE org_id = NEW.org_id AND role_id = NEW.id
    RETURNING *
  LOOP
    PERFORM private.ensure_member_operation(NEW.org_id, m);
  END LOOP;
  RETURN NULL;
END
$$;
CREATE TRIGGER org_roles_propagate AFTER UPDATE ON public.org_roles
  FOR EACH ROW EXECUTE FUNCTION private.org_roles_propagate();

ALTER TABLE public.org_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_roles FORCE ROW LEVEL SECURITY;
GRANT SELECT ON public.org_roles TO authenticated;
CREATE POLICY "org_roles: members read" ON public.org_roles FOR SELECT TO authenticated
  USING (private.is_member(org_id));

-- Writes go through the functions below: they validate, keep the defaults
-- undeletable and stop a member from taking team management from themselves.

CREATE FUNCTION private.assert_can_manage_roles(org text) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF NOT private.can(org, 'canManageOperators') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
END
$$;

CREATE FUNCTION private.assert_keeps_own_access(org text, p_role text, perms jsonb) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF (private.membership(org)).role_id = p_role
     AND NOT coalesce((private.normalize_permissions(perms) ->> 'canManageOperators')::boolean, false) THEN
    RAISE EXCEPTION 'cannot_remove_own_team_access' USING ERRCODE = 'P0001';
  END IF;
END
$$;

CREATE FUNCTION public.create_org_role(p_org_id text, p_name text, p_description text, p_permissions jsonb)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  new_id text := gen_random_uuid()::text;
BEGIN
  PERFORM private.assert_can_manage_roles(p_org_id);
  INSERT INTO public.org_roles (org_id, id, name, description, base_key, permissions)
  VALUES (p_org_id, new_id, p_name, p_description, NULL, coalesce(p_permissions, '{}'::jsonb));
  RETURN new_id;
END
$$;

CREATE FUNCTION public.update_org_role(p_org_id text, p_role_id text, p_name text, p_description text, p_permissions jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.assert_can_manage_roles(p_org_id);
  PERFORM private.assert_keeps_own_access(p_org_id, p_role_id, p_permissions);
  UPDATE public.org_roles
  SET name = p_name, description = p_description, permissions = coalesce(p_permissions, '{}'::jsonb)
  WHERE org_id = p_org_id AND id = p_role_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'role_not_found' USING ERRCODE = 'P0002';
  END IF;
END
$$;

CREATE FUNCTION public.restore_org_role(p_org_id text, p_role_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  base text;
BEGIN
  PERFORM private.assert_can_manage_roles(p_org_id);
  SELECT r.base_key INTO base FROM public.org_roles r WHERE r.org_id = p_org_id AND r.id = p_role_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'role_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF base IS NULL THEN
    RAISE EXCEPTION 'not_a_default_role' USING ERRCODE = 'P0001';
  END IF;
  PERFORM private.assert_keeps_own_access(p_org_id, p_role_id, private.default_permissions(base));
  UPDATE public.org_roles
  SET name = private.default_role_name(base), description = private.default_role_description(base),
      permissions = private.default_permissions(base)
  WHERE org_id = p_org_id AND id = p_role_id;
END
$$;

CREATE FUNCTION public.duplicate_org_role(p_org_id text, p_role_id text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  src public.org_roles;
  new_id text := gen_random_uuid()::text;
  candidate text;
  attempt int;
BEGIN
  PERFORM private.assert_can_manage_roles(p_org_id);
  SELECT * INTO src FROM public.org_roles WHERE org_id = p_org_id AND id = p_role_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'role_not_found' USING ERRCODE = 'P0002';
  END IF;
  FOR attempt IN 1..50 LOOP
    candidate := left(src.name, 45) || ' (cópia' || CASE WHEN attempt > 1 THEN ' ' || attempt ELSE '' END || ')';
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.org_roles r WHERE r.org_id = p_org_id AND lower(r.name) = lower(candidate));
  END LOOP;
  INSERT INTO public.org_roles (org_id, id, name, description, base_key, permissions)
  VALUES (p_org_id, new_id, candidate, src.description, NULL, src.permissions);
  RETURN new_id;
END
$$;

CREATE FUNCTION public.delete_org_role(p_org_id text, p_role_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
  UPDATE public.memberships SET role_id = role
  WHERE org_id = p_org_id AND role_id = p_role_id;
  DELETE FROM public.org_roles WHERE org_id = p_org_id AND id = p_role_id;
END
$$;

CREATE FUNCTION public.assign_member_role(p_org_id text, p_membership_id text, p_role_id text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target public.memberships;
BEGIN
  PERFORM private.assert_can_manage_roles(p_org_id);
  SELECT * INTO target FROM public.memberships WHERE org_id = p_org_id AND id = p_membership_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'membership_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF target.role = 'owner' THEN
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
  RETURN target.role;
END
$$;

REVOKE ALL ON FUNCTION public.create_org_role(text, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_org_role(text, text, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.restore_org_role(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duplicate_org_role(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.delete_org_role(text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.assign_member_role(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_org_role(text, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_org_role(text, text, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_org_role(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duplicate_org_role(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_org_role(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_member_role(text, text, text) TO authenticated;

-- Invites carry the role; accepting applies it (the membership trigger
-- derives flags and kind) and opens the agenda when the role has one.
CREATE OR REPLACE FUNCTION public.accept_invite(p_org_id text, p_invite_id text, p_token text)
RETURNS TABLE (outcome text, role text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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

  INSERT INTO public.memberships AS m (org_id, id, user_id, role, role_id, status, access_unit_ids, invited_by, joined_at, permissions, updated_at)
  VALUES (p_org_id, p_org_id || '_' || caller, caller, inv.role, coalesce(inv.role_id, inv.role), 'active',
          CASE WHEN inv.unit_id IS NULL THEN NULL ELSE jsonb_build_array(inv.unit_id) END,
          inv.invited_by, now(), private.default_permissions(inv.role), now())
  ON CONFLICT (org_id, id) DO UPDATE
    SET role = excluded.role, role_id = excluded.role_id, status = 'active',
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
                AND ci.archived_at IS NULL AND ci.unit_ids ? inv.unit_id), '[]'::jsonb) END,
            NULL, now(), now());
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
  RETURN QUERY SELECT 'accepted'::text, joined.role;
END
$$;
