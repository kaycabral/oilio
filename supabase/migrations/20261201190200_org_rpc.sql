-- Org lifecycle writes that RLS alone cannot express (ADR 0021): each one
-- touches rows the caller is not yet allowed to write (a new org, a
-- membership granted by an invite, another person's `users` row), so they run
-- as SECURITY DEFINER and validate the caller themselves, in one transaction.

-- Role defaults, mirrored from `defaultPermissionsForRole` (@/domain).
CREATE FUNCTION private.default_permissions(role text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'canHaveAgenda', role = 'member_operator',
    'canManageOwnAgenda', role = 'member_operator',
    'canCreateAppointment', true,
    'canCancelAppointment', true,
    'canManageCustomers', role IN ('owner', 'manager', 'receptionist'),
    'canManageOperators', role IN ('owner', 'manager'),
    'canManageCatalog', role IN ('owner', 'manager'),
    'canViewFinancials', role IN ('owner', 'manager'),
    'canManagePlans', role IN ('owner', 'manager'),
    'canManageSubscriptions', role IN ('owner', 'manager'),
    'canManageBilling', role = 'owner',
    'canBeBooked', role = 'member_operator',
    'canEarnCommission', role = 'member_operator')
$$;

REVOKE EXECUTE ON FUNCTION private.default_permissions(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.default_permissions(text) TO authenticated;

-- Onboarding: the caller creates an org and becomes its owner. A free-tier
-- owner gets one org; a second needs one of their orgs on a paid tier. The
-- slug is the first free of `base`, `base-2` … `base-20`.
CREATE FUNCTION public.create_org(p_name text, p_slug text, p_vertical text)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
    WHERE m.user_id = caller AND m.role = 'owner' AND m.status = 'active'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.memberships m
    JOIN public.org_billing b ON b.org_id = m.org_id
    WHERE m.user_id = caller AND m.role = 'owner' AND m.status = 'active' AND b.tier <> 'free'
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

  INSERT INTO public.memberships (org_id, id, user_id, role, status, rls_unit_scope, invited_by, joined_at, permissions, updated_at)
  VALUES (new_org, new_org || '_' || caller, caller, 'owner', 'active', NULL, NULL, now(),
          private.default_permissions('owner'), now());

  UPDATE public.users SET current_org_id = new_org, updated_at = now() WHERE uid = caller;
  RETURN new_org;
END
$$;

-- What an invite link shows before (and without) signing in: nothing unless
-- the token matches the stored sha256 hash.
CREATE FUNCTION public.invite_preview(p_org_id text, p_invite_id text, p_token text)
RETURNS TABLE (outcome text, role text, org_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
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
         inv.role,
         (SELECT o.name FROM public.orgs o WHERE o.org_id = p_org_id);
END
$$;

-- Accepting an invite: validates the token, then creates the membership
-- (and the member operation of a professional), consumes the invite
-- (first-accept-wins) and makes the org the caller's current one. An expired
-- invite is flagged and reported instead.
CREATE FUNCTION public.accept_invite(p_org_id text, p_invite_id text, p_token text)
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

  UPDATE public.users SET current_org_id = p_org_id, updated_at = now() WHERE uid = caller;
  RETURN QUERY SELECT 'accepted'::text, inv.role;
END
$$;

-- A member with canManageCustomers registers a customer who has no account
-- yet: a stub `users` row (unclaimed) plus the org's customer and link.
-- A WhatsApp already taken raises users_mobile_unique (23505).
CREATE FUNCTION public.register_customer(
  p_org_id text, p_name text, p_mobile text,
  p_email text DEFAULT NULL, p_birth_date text DEFAULT NULL, p_acquisition jsonb DEFAULT NULL)
RETURNS TABLE (customer_id text, user_id text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  new_user text := gen_random_uuid()::text;
  new_customer text := gen_random_uuid()::text;
BEGIN
  IF NOT private.can(p_org_id, 'canManageCustomers') THEN
    RAISE EXCEPTION 'canManageCustomers required' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.users (uid, email, display_name, email_verified, mobile, birth_date, completion_completed, created_at, updated_at)
  VALUES (new_user, p_email, btrim(p_name), false, p_mobile, p_birth_date, false, now(), now());

  INSERT INTO public.customers (org_id, id, user_id, acquisition, created_at, updated_at)
  VALUES (p_org_id, new_customer, new_user, p_acquisition, now(), now());

  INSERT INTO public.org_links (user_id, org_id, linked_at) VALUES (new_user, p_org_id, now())
  ON CONFLICT DO NOTHING;

  RETURN QUERY SELECT new_customer, new_user;
END
$$;

-- Self-signup: the caller becomes a customer of an org (idempotent).
CREATE FUNCTION public.join_org_as_customer(p_org_id text, p_acquisition jsonb DEFAULT NULL)
RETURNS TABLE (customer_id text, created boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  caller text := private.current_uid();
  existing text;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.orgs o WHERE o.org_id = p_org_id) THEN
    RAISE EXCEPTION 'org not found' USING ERRCODE = 'P0002';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('customer:' || p_org_id || ':' || caller));

  INSERT INTO public.org_links (user_id, org_id, linked_at) VALUES (caller, p_org_id, now())
  ON CONFLICT DO NOTHING;

  SELECT c.id INTO existing FROM public.customers c
  WHERE c.org_id = p_org_id AND c.user_id = caller LIMIT 1;
  IF existing IS NOT NULL THEN
    RETURN QUERY SELECT existing, false;
    RETURN;
  END IF;

  existing := gen_random_uuid()::text;
  INSERT INTO public.customers (org_id, id, user_id, acquisition, created_at, updated_at)
  VALUES (p_org_id, existing, caller, p_acquisition, now(), now());
  RETURN QUERY SELECT existing, true;
END
$$;

-- A customer schedules the end of their own subscription at the period end
-- (subscriptions are otherwise written only with canManageSubscriptions).
-- Returns false when it is not theirs, already ended or already scheduled.
CREATE FUNCTION public.cancel_own_subscription(p_org_id text, p_subscription_id text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  caller text := private.current_uid();
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501';
  END IF;
  UPDATE public.subscriptions s
  SET cancel_at_period_end = true, cancellation_reason = 'self_cancel', updated_at = now()
  WHERE s.org_id = p_org_id AND s.id = p_subscription_id AND s.customer_user_id = caller
    AND s.status IN ('active', 'past_due') AND NOT s.cancel_at_period_end;
  RETURN FOUND;
END
$$;

REVOKE EXECUTE ON FUNCTION public.cancel_own_subscription(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_own_subscription(text, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.create_org(text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.invite_preview(text, text, text) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.accept_invite(text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.register_customer(text, text, text, text, text, jsonb) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.join_org_as_customer(text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_org(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.invite_preview(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_invite(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_customer(text, text, text, text, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_org_as_customer(text, jsonb) TO authenticated;
