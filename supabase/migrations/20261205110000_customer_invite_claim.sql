-- A customer invite sent by the front desk carries a one-time claim on the
-- customer row the establishment registered (name, WhatsApp, birth date). The
-- person who opens it signs in with their own account and the claim folds that
-- row into their identity: the user is the identity, the customer is one row per
-- org linked to it. users_mobile_unique stays: a WhatsApp identifies at most one
-- claimed account, so a claim never takes over a number another account owns.

ALTER TABLE public.customers
  ADD COLUMN claim_token_hash text,
  ADD COLUMN claim_expires_at timestamptz,
  ADD CONSTRAINT customers_claim_consistency
    CHECK ((claim_token_hash IS NULL) = (claim_expires_at IS NULL));

CREATE FUNCTION public.issue_customer_invite(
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
        claim_token_hash = CASE WHEN found_claimed IS NULL THEN p_token_hash END,
        claim_expires_at = CASE WHEN found_claimed IS NULL THEN now() + interval '7 days' END,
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

CREATE FUNCTION public.claim_customer_invite(p_org_id text, p_customer_id text, p_token text)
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
  IF stub.claimed_at IS NOT NULL OR stub.anonymized_at IS NOT NULL THEN
    RETURN QUERY SELECT 'invalid'::text, NULL::text;
    RETURN;
  END IF;
  IF stub.mobile IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.users o
    WHERE o.mobile = stub.mobile AND o.claimed_at IS NOT NULL AND o.uid <> caller
  ) THEN
    RETURN QUERY SELECT 'mobile_owned_by_other'::text, NULL::text;
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('customer:' || p_org_id || ':' || caller));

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

REVOKE EXECUTE ON FUNCTION public.issue_customer_invite(text, text, text, text, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.claim_customer_invite(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.issue_customer_invite(text, text, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_customer_invite(text, text, text) TO authenticated;
