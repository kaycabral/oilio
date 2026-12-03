-- A WhatsApp typed by the establishment is a contact, not an identity: it is
-- unique only among claimed accounts. An unclaimed customer (registered at the
-- front desk) no longer blocks the owner of that number from signing up, nor
-- another establishment from registering the same person. Within one
-- establishment, register_customer still refuses a duplicate.

DROP INDEX public.users_mobile_unique;
CREATE UNIQUE INDEX users_mobile_unique ON public.users USING btree (mobile)
  WHERE (mobile IS NOT NULL AND claimed_at IS NOT NULL);

CREATE OR REPLACE FUNCTION public.register_customer(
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

  PERFORM pg_advisory_xact_lock(hashtext('customer-mobile:' || p_org_id || ':' || coalesce(p_mobile, '')));
  IF p_mobile IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.customers c JOIN public.users u ON u.uid = c.user_id
    WHERE c.org_id = p_org_id AND c.deactivated_at IS NULL AND u.mobile = p_mobile
  ) THEN
    RAISE EXCEPTION 'duplicate key value violates unique constraint "customers_org_mobile_unique"'
      USING ERRCODE = '23505';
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

-- The establishment edits a customer it registered (no account of their own
-- yet). A customer with an account manages their own profile.
CREATE FUNCTION public.update_customer(
  p_org_id text, p_customer_id text, p_name text, p_mobile text, p_birth_date text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target text;
  target_claimed timestamptz;
BEGIN
  IF NOT private.can(p_org_id, 'canManageCustomers') THEN
    RAISE EXCEPTION 'canManageCustomers required' USING ERRCODE = '42501';
  END IF;

  SELECT c.user_id, u.claimed_at INTO target, target_claimed
  FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  WHERE c.org_id = p_org_id AND c.id = p_customer_id AND c.deactivated_at IS NULL;
  IF target IS NULL THEN
    RAISE EXCEPTION 'customer not found' USING ERRCODE = 'P0002';
  END IF;
  IF target_claimed IS NOT NULL THEN
    RAISE EXCEPTION 'customer manages their own profile' USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('customer-mobile:' || p_org_id || ':' || coalesce(p_mobile, '')));
  IF p_mobile IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.customers c JOIN public.users u ON u.uid = c.user_id
    WHERE c.org_id = p_org_id AND c.deactivated_at IS NULL AND u.mobile = p_mobile AND c.user_id <> target
  ) THEN
    RAISE EXCEPTION 'duplicate key value violates unique constraint "customers_org_mobile_unique"'
      USING ERRCODE = '23505';
  END IF;

  UPDATE public.users
  SET display_name = btrim(p_name), mobile = p_mobile, birth_date = p_birth_date, updated_at = now()
  WHERE uid = target;
END
$$;

REVOKE EXECUTE ON FUNCTION public.update_customer(text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_customer(text, text, text, text, text) TO authenticated;
