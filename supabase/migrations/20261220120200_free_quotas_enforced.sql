-- Every Free limit is enforced by the database, not only the customer one (#263):
-- services and products, categories, subscription plans and active subscribers.
-- A row counts when it enters the counted set, by INSERT or by coming back
-- (restored from the archive, a customer reactivated, a subscription active
-- again). Staff on a Free org only; a paid org, the service role and a person
-- joining as a customer are never refused. Rows past the limit that already
-- exist stay; only new entries are refused.

CREATE FUNCTION private.free_quota_used(p_org_id text, p_quota text) RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE p_quota
    WHEN 'customers' THEN (SELECT count(*) FROM public.customers
      WHERE org_id = p_org_id AND archived_at IS NULL AND deactivated_at IS NULL)
    WHEN 'catalogItems' THEN (SELECT count(*) FROM public.catalog_items
      WHERE org_id = p_org_id AND archived_at IS NULL)
    WHEN 'categories' THEN (SELECT count(*) FROM public.categories
      WHERE org_id = p_org_id AND archived_at IS NULL)
    WHEN 'plans' THEN (SELECT count(*) FROM public.subscription_plans
      WHERE org_id = p_org_id AND archived_at IS NULL)
    WHEN 'subscriptions' THEN (SELECT count(*) FROM public.subscriptions
      WHERE org_id = p_org_id AND status IN ('active', 'past_due'))
  END
$$;

CREATE FUNCTION private.free_quota_left(p_org_id text, p_quota text) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE WHEN private.org_runs_paid(p_org_id) THEN NULL
    ELSE greatest(0, private.free_limit(p_quota) - private.free_quota_used(p_org_id, p_quota))::integer END
$$;

CREATE OR REPLACE FUNCTION private.customer_quota_left(p_org_id text) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.free_quota_left(p_org_id, 'customers')
$$;

CREATE OR REPLACE FUNCTION private.catalog_quota_left(p_org_id text, p_quota text) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.free_quota_left(p_org_id, p_quota)
$$;

-- Trigger argument: the quota the row counts toward. The WHEN clause of each
-- trigger decides that the row is entering the counted set.
CREATE FUNCTION private.enforce_free_quota() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_quota text := TG_ARGV[0];
BEGIN
  IF NOT private.is_member(NEW.org_id) OR private.org_runs_paid(NEW.org_id) THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('free-quota:' || v_quota || ':' || NEW.org_id));
  IF private.free_quota_used(NEW.org_id, v_quota) >= private.free_limit(v_quota) THEN
    RAISE EXCEPTION 'free quota reached: %', v_quota USING ERRCODE = '54000';
  END IF;
  RETURN NEW;
END
$$;

DROP TRIGGER customers_free_quota ON public.customers;
DROP FUNCTION private.enforce_customer_quota();
DROP FUNCTION private.active_customer_count(text);

CREATE TRIGGER customers_free_quota_insert BEFORE INSERT ON public.customers
  FOR EACH ROW WHEN (NEW.archived_at IS NULL AND NEW.deactivated_at IS NULL)
  EXECUTE FUNCTION private.enforce_free_quota('customers');
CREATE TRIGGER customers_free_quota_restore BEFORE UPDATE OF archived_at, deactivated_at ON public.customers
  FOR EACH ROW WHEN ((OLD.archived_at IS NOT NULL OR OLD.deactivated_at IS NOT NULL)
    AND NEW.archived_at IS NULL AND NEW.deactivated_at IS NULL)
  EXECUTE FUNCTION private.enforce_free_quota('customers');

CREATE TRIGGER catalog_items_free_quota_insert BEFORE INSERT ON public.catalog_items
  FOR EACH ROW WHEN (NEW.archived_at IS NULL)
  EXECUTE FUNCTION private.enforce_free_quota('catalogItems');
CREATE TRIGGER catalog_items_free_quota_restore BEFORE UPDATE OF archived_at ON public.catalog_items
  FOR EACH ROW WHEN (OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL)
  EXECUTE FUNCTION private.enforce_free_quota('catalogItems');

CREATE TRIGGER categories_free_quota_insert BEFORE INSERT ON public.categories
  FOR EACH ROW WHEN (NEW.archived_at IS NULL)
  EXECUTE FUNCTION private.enforce_free_quota('categories');
CREATE TRIGGER categories_free_quota_restore BEFORE UPDATE OF archived_at ON public.categories
  FOR EACH ROW WHEN (OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL)
  EXECUTE FUNCTION private.enforce_free_quota('categories');

CREATE TRIGGER subscription_plans_free_quota_insert BEFORE INSERT ON public.subscription_plans
  FOR EACH ROW WHEN (NEW.archived_at IS NULL)
  EXECUTE FUNCTION private.enforce_free_quota('plans');
CREATE TRIGGER subscription_plans_free_quota_restore BEFORE UPDATE OF archived_at ON public.subscription_plans
  FOR EACH ROW WHEN (OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL)
  EXECUTE FUNCTION private.enforce_free_quota('plans');

CREATE TRIGGER subscriptions_free_quota_insert BEFORE INSERT ON public.subscriptions
  FOR EACH ROW WHEN (NEW.status IN ('active', 'past_due'))
  EXECUTE FUNCTION private.enforce_free_quota('subscriptions');
CREATE TRIGGER subscriptions_free_quota_restore BEFORE UPDATE OF status ON public.subscriptions
  FOR EACH ROW WHEN (OLD.status NOT IN ('active', 'past_due') AND NEW.status IN ('active', 'past_due'))
  EXECUTE FUNCTION private.enforce_free_quota('subscriptions');

REVOKE ALL ON FUNCTION private.free_quota_used(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.free_quota_left(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.enforce_free_quota() FROM PUBLIC;
