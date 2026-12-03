-- An account is its login, never its phone. users.mobile is contact data: two
-- accounts may share a WhatsApp (the owner of one business who is a customer of
-- another under a second login, a family on one phone). Ownership of a customer
-- row registered by the front desk is proven by possession of the invite link
-- sent to that WhatsApp (the claim token), never by a typed number. Within one
-- org the WhatsApp still dedupes the customers the front desk registers
-- (register_customer, update_customer, issue_customer_invite).

DROP INDEX public.users_mobile_unique;
CREATE INDEX users_mobile_idx ON public.users USING btree (mobile) WHERE (mobile IS NOT NULL);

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
  WHERE u.uid = caller AND u.mobile IS NULL AND inv.mobile IS NOT NULL;
  UPDATE public.users u SET display_name = btrim(inv.invitee_name), updated_at = now()
  WHERE u.uid = caller AND inv.invitee_name IS NOT NULL
    AND char_length(btrim(coalesce(u.display_name, ''))) = 0;
  UPDATE public.users u SET completion_completed = true, updated_at = now()
  WHERE u.uid = caller AND NOT u.completion_completed AND u.anonymized_at IS NULL;

  UPDATE public.users SET current_org_id = p_org_id, updated_at = now() WHERE uid = caller;
  RETURN QUERY SELECT 'accepted'::text, joined.role;
END
$$;

-- The invite always carries a claim: the token, delivered to the WhatsApp, is the
-- proof. A row that already belongs to another account is never handed over;
-- the holder becomes their own customer of the org instead.
CREATE OR REPLACE FUNCTION public.issue_customer_invite(
  p_org_id text, p_unit_id text, p_mobile text, p_token_hash text,
  p_name text DEFAULT NULL, p_birth_date text DEFAULT NULL)
RETURNS TABLE (customer_id text, has_account boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  found_customer text;
  found_claimed timestamptz;
  new_user text;
BEGIN
  IF NOT private.can(p_org_id, 'canManageCustomers') THEN
    RAISE EXCEPTION 'canManageCustomers required' USING ERRCODE = '42501';
  END IF;
  IF NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'unit not accessible' USING ERRCODE = '42501';
  END IF;
  IF p_mobile IS NULL OR p_token_hash IS NULL OR char_length(p_token_hash) <> 64 THEN
    RAISE EXCEPTION 'mobile and token required' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('customer-mobile:' || p_org_id || ':' || p_mobile));

  SELECT c.id, u.claimed_at INTO found_customer, found_claimed
  FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  WHERE c.org_id = p_org_id AND c.deactivated_at IS NULL AND u.mobile = p_mobile
  ORDER BY u.claimed_at NULLS LAST, c.created_at
  LIMIT 1;

  IF found_customer IS NOT NULL THEN
    UPDATE public.customers c
    SET home_unit_id = coalesce(c.home_unit_id, p_unit_id),
        claim_token_hash = p_token_hash,
        claim_expires_at = now() + interval '7 days',
        updated_at = now()
    WHERE c.org_id = p_org_id AND c.id = found_customer;
    RETURN QUERY SELECT found_customer, found_claimed IS NOT NULL;
    RETURN;
  END IF;

  new_user := gen_random_uuid()::text;
  found_customer := gen_random_uuid()::text;

  INSERT INTO public.users (uid, email, display_name, email_verified, mobile, birth_date, completion_completed, created_at, updated_at)
  VALUES (new_user, NULL, nullif(btrim(p_name), ''), false, p_mobile, p_birth_date, false, now(), now());

  INSERT INTO public.customers (org_id, id, user_id, home_unit_id, claim_token_hash, claim_expires_at, created_at, updated_at)
  VALUES (p_org_id, found_customer, new_user, p_unit_id, p_token_hash, now() + interval '7 days', now(), now());

  INSERT INTO public.org_links (user_id, org_id, linked_at) VALUES (new_user, p_org_id, now())
  ON CONFLICT DO NOTHING;

  RETURN QUERY SELECT found_customer, false;
END
$$;

CREATE OR REPLACE FUNCTION public.claim_customer_invite(p_org_id text, p_customer_id text, p_token text)
RETURNS TABLE (outcome text, customer_id text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  caller text := private.current_uid();
  placeholder public.customers;
  stub public.users;
  me public.users;
  own_customer text;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'not signed in' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO placeholder FROM public.customers c
  WHERE c.org_id = p_org_id AND c.id = p_customer_id
  FOR UPDATE;
  IF placeholder.id IS NULL OR placeholder.deactivated_at IS NOT NULL THEN
    RETURN QUERY SELECT 'invalid'::text, NULL::text;
    RETURN;
  END IF;
  IF placeholder.user_id = caller THEN
    RETURN QUERY SELECT 'already_linked'::text, placeholder.id;
    RETURN;
  END IF;
  IF placeholder.claim_token_hash IS NULL
     OR placeholder.claim_token_hash <> encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') THEN
    RETURN QUERY SELECT 'invalid'::text, NULL::text;
    RETURN;
  END IF;
  IF placeholder.claim_expires_at < now() THEN
    RETURN QUERY SELECT 'expired'::text, NULL::text;
    RETURN;
  END IF;

  SELECT * INTO stub FROM public.users u WHERE u.uid = placeholder.user_id FOR UPDATE;
  IF stub.anonymized_at IS NOT NULL THEN
    RETURN QUERY SELECT 'invalid'::text, NULL::text;
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('customer:' || p_org_id || ':' || caller));

  IF stub.claimed_at IS NOT NULL THEN
    UPDATE public.customers c SET claim_token_hash = NULL, claim_expires_at = NULL, updated_at = now()
    WHERE c.org_id = p_org_id AND c.id = placeholder.id;
    SELECT c.id INTO own_customer FROM public.customers c
    WHERE c.org_id = p_org_id AND c.user_id = caller
    ORDER BY c.deactivated_at NULLS FIRST, c.created_at
    LIMIT 1;
    IF own_customer IS NULL THEN
      own_customer := gen_random_uuid()::text;
      INSERT INTO public.customers (org_id, id, user_id, home_unit_id, created_at, updated_at)
      VALUES (p_org_id, own_customer, caller, placeholder.home_unit_id, now(), now());
    ELSE
      UPDATE public.customers c
      SET home_unit_id = coalesce(c.home_unit_id, placeholder.home_unit_id),
          deactivated_at = NULL, archived_at = NULL, updated_at = now()
      WHERE c.org_id = p_org_id AND c.id = own_customer;
    END IF;
    INSERT INTO public.org_links (user_id, org_id, linked_at) VALUES (caller, p_org_id, now())
    ON CONFLICT DO NOTHING;
    RETURN QUERY SELECT 'joined'::text, own_customer;
    RETURN;
  END IF;

  SELECT c.id INTO own_customer FROM public.customers c
  WHERE c.org_id = p_org_id AND c.user_id = caller AND c.id <> placeholder.id
  ORDER BY c.deactivated_at NULLS FIRST, c.created_at
  LIMIT 1;

  IF own_customer IS NULL THEN
    UPDATE public.customers c
    SET user_id = caller, claim_token_hash = NULL, claim_expires_at = NULL, updated_at = now()
    WHERE c.org_id = p_org_id AND c.id = placeholder.id;
    own_customer := placeholder.id;
  ELSE
    UPDATE public.appointments t SET customer_id = own_customer WHERE t.org_id = p_org_id AND t.customer_id = placeholder.id;
    UPDATE public.orders t SET customer_id = own_customer WHERE t.org_id = p_org_id AND t.customer_id = placeholder.id;
    UPDATE public.charges t SET customer_id = own_customer WHERE t.org_id = p_org_id AND t.customer_id = placeholder.id;
    UPDATE public.subscriptions t SET customer_id = own_customer WHERE t.org_id = p_org_id AND t.customer_id = placeholder.id;
    UPDATE public.notifications t SET customer_id = own_customer WHERE t.org_id = p_org_id AND t.customer_id = placeholder.id;
    UPDATE public.client_funnel_events t SET customer_id = own_customer WHERE t.org_id = p_org_id AND t.customer_id = placeholder.id;
    UPDATE public.customers c
    SET home_unit_id = coalesce(c.home_unit_id, placeholder.home_unit_id),
        acquisition = coalesce(c.acquisition, placeholder.acquisition),
        deactivated_at = NULL, archived_at = NULL, updated_at = now()
    WHERE c.org_id = p_org_id AND c.id = own_customer;
    DELETE FROM public.customers c WHERE c.org_id = p_org_id AND c.id = placeholder.id;
  END IF;

  UPDATE public.appointments t SET customer_user_id = caller
  WHERE t.org_id = p_org_id AND t.customer_user_id = stub.uid;
  UPDATE public.subscriptions t SET customer_user_id = caller
  WHERE t.org_id = p_org_id AND t.customer_user_id = stub.uid;

  INSERT INTO public.org_links (user_id, org_id, linked_at) VALUES (caller, p_org_id, now())
  ON CONFLICT DO NOTHING;

  IF NOT EXISTS (SELECT 1 FROM public.customers c WHERE c.user_id = stub.uid)
     AND NOT EXISTS (SELECT 1 FROM public.appointments a WHERE a.customer_user_id = stub.uid)
     AND NOT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.customer_user_id = stub.uid) THEN
    DELETE FROM public.org_links l WHERE l.user_id = stub.uid;
    DELETE FROM public.users u WHERE u.uid = stub.uid;
  ELSE
    DELETE FROM public.org_links l WHERE l.user_id = stub.uid AND l.org_id = p_org_id;
  END IF;

  SELECT * INTO me FROM public.users u WHERE u.uid = caller FOR UPDATE;
  IF NOT me.completion_completed AND me.anonymized_at IS NULL THEN
    UPDATE public.users u
    SET display_name = coalesce(nullif(btrim(stub.display_name), ''), u.display_name),
        birth_date = coalesce(stub.birth_date, u.birth_date),
        mobile = coalesce(stub.mobile, u.mobile),
        updated_at = now()
    WHERE u.uid = caller;
  END IF;

  RETURN QUERY SELECT 'claimed'::text, own_customer;
END
$$;

