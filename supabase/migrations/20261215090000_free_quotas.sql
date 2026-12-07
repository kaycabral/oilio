-- Free plan limits live in one place: this table. The app reads it for its
-- messages and gates; the database enforces it, so a client calling the Data
-- API directly cannot go past it. Changing a limit is an UPDATE here.

CREATE TABLE public.free_quotas (
  quota text PRIMARY KEY CONSTRAINT free_quotas_quota_check CHECK (quota IN (
    'customers', 'catalogItems', 'categories', 'plans', 'subscriptions', 'selfBookingsPerMonth')),
  max_count integer NOT NULL CONSTRAINT free_quotas_max_count_check CHECK (max_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.free_quotas (quota, max_count) VALUES
  ('customers', 100),
  ('catalogItems', 20),
  ('categories', 5),
  ('plans', 1),
  ('subscriptions', 5),
  ('selfBookingsPerMonth', 30);

ALTER TABLE public.free_quotas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "free_quotas: everyone reads" ON public.free_quotas FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.free_quotas FROM anon, authenticated;
GRANT SELECT ON public.free_quotas TO anon, authenticated;

CREATE FUNCTION private.free_limit(p_quota text) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT max_count FROM public.free_quotas WHERE quota = p_quota
$$;

-- The org runs on a paid plan when any active unit does and is not paused.
CREATE FUNCTION private.org_runs_paid(p_org_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.units u
    WHERE u.org_id = p_org_id AND u.archived_at IS NULL
      AND private.unit_runs_paid(p_org_id, u.id)
      AND NOT private.unit_is_paused(p_org_id, u.id))
$$;

CREATE FUNCTION private.active_customer_count(p_org_id text) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT count(*) FROM public.customers c
  WHERE c.org_id = p_org_id AND c.archived_at IS NULL AND c.deactivated_at IS NULL
$$;

-- New customers the org can still register: NULL when unlimited.
CREATE FUNCTION private.customer_quota_left(p_org_id text) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN private.org_runs_paid(p_org_id) THEN NULL
    ELSE greatest(0, private.free_limit('customers') - private.active_customer_count(p_org_id))::integer END
$$;

CREATE FUNCTION public.customer_quota_left(p_org_id text) RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.is_member(p_org_id) THEN
    RAISE EXCEPTION 'member required' USING ERRCODE = '42501';
  END IF;
  RETURN private.customer_quota_left(p_org_id);
END
$$;

-- Staff registering a customer past the Free limit is refused, whatever the
-- path. A person joining as a customer themselves is never turned away.
CREATE FUNCTION private.enforce_customer_quota() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.is_member(NEW.org_id) OR private.org_runs_paid(NEW.org_id) THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('customer-quota:' || NEW.org_id));
  IF private.active_customer_count(NEW.org_id) >= private.free_limit('customers') THEN
    RAISE EXCEPTION 'free quota reached: customers' USING ERRCODE = '54000';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER customers_free_quota BEFORE INSERT ON public.customers
  FOR EACH ROW EXECUTE FUNCTION private.enforce_customer_quota();

CREATE OR REPLACE FUNCTION private.self_booking_quota_reached(p_org_id text, p_unit_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT NOT private.unit_runs_paid(p_org_id, p_unit_id)
     AND private.self_booking_count(p_org_id, p_unit_id) >= private.free_limit('selfBookingsPerMonth')
$$;

REVOKE ALL ON FUNCTION private.free_limit(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.org_runs_paid(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.active_customer_count(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.customer_quota_left(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.enforce_customer_quota() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.customer_quota_left(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.customer_quota_left(text) TO authenticated;
