-- Per-unit billing (#240). Each unit has its own Stripe subscription; the org
-- keeps only the Stripe customer (org_billing.stripe_customer_id).
--
-- A row exists for every unit that is paying or owes a payment:
--   * a live subscription (active, trialing, past_due), written by the Stripe
--     webhook (service role only);
--   * an unpaid unit of an org with 2+ active units, written by the trigger
--     below: an org with more than one unit pays for every unit, and the grace
--     period starts when the unit becomes billable.
-- A unit with no row is Free (only possible while it is the org's single unit).
CREATE TABLE public.unit_billing (
    org_id text NOT NULL,
    unit_id text NOT NULL,
    tier text NOT NULL DEFAULT 'pro',
    status text NOT NULL,
    billing_cycle text,
    stripe_subscription_id text,
    current_period_end timestamptz,
    cancel_at_period_end boolean NOT NULL DEFAULT false,
    payment_due_since timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT unit_billing_pkey PRIMARY KEY (org_id, unit_id),
    CONSTRAINT unit_billing_unit_fk FOREIGN KEY (org_id, unit_id)
        REFERENCES public.units(org_id, id) ON DELETE CASCADE,
    CONSTRAINT unit_billing_subscription_key UNIQUE (stripe_subscription_id),
    CONSTRAINT unit_billing_tier_check CHECK (tier IN ('pro', 'max')),
    CONSTRAINT unit_billing_status_check
        CHECK (status IN ('active', 'trialing', 'past_due', 'canceled', 'incomplete')),
    CONSTRAINT unit_billing_cycle_check
        CHECK (billing_cycle IS NULL OR billing_cycle IN ('monthly', 'annual')),
    CONSTRAINT unit_billing_due_consistency
        CHECK ((status IN ('active', 'trialing')) = (payment_due_since IS NULL))
);

ALTER TABLE public.unit_billing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unit_billing FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.unit_billing FROM anon, authenticated;
GRANT SELECT ON public.unit_billing TO authenticated;
CREATE POLICY "unit_billing: members read" ON public.unit_billing
    FOR SELECT TO authenticated USING (private.is_member(org_id));

-- An org with 2+ active units owes a payment for every unit without a row.
CREATE FUNCTION private.mark_unpaid_units_due(org text)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  INSERT INTO public.unit_billing (org_id, unit_id, status, payment_due_since)
  SELECT u.org_id, u.id, 'incomplete', now()
  FROM public.units u
  WHERE u.org_id = org AND u.archived_at IS NULL
    AND (SELECT count(*) FROM public.units a WHERE a.org_id = org AND a.archived_at IS NULL) >= 2
  ON CONFLICT (org_id, unit_id) DO NOTHING;
$function$;

CREATE FUNCTION private.units_billing_trigger()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM private.mark_unpaid_units_due(NEW.org_id);
  RETURN NULL;
END
$function$;

CREATE TRIGGER units_billing_after_insert
    AFTER INSERT ON public.units
    FOR EACH ROW EXECUTE FUNCTION private.units_billing_trigger();
CREATE TRIGGER units_billing_after_unarchive
    AFTER UPDATE OF archived_at ON public.units
    FOR EACH ROW WHEN (OLD.archived_at IS NOT NULL AND NEW.archived_at IS NULL)
    EXECUTE FUNCTION private.units_billing_trigger();

REVOKE ALL ON FUNCTION private.mark_unpaid_units_due(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.units_billing_trigger() FROM PUBLIC, anon, authenticated;

-- Whether the org pays for at least one unit (a live subscription).
CREATE FUNCTION private.org_has_paid_unit(org text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.unit_billing b
    WHERE b.org_id = org AND b.stripe_subscription_id IS NOT NULL
      AND b.status IN ('active', 'trialing', 'past_due'));
$function$;

REVOKE ALL ON FUNCTION private.org_has_paid_unit(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.org_has_paid_unit(text) TO authenticated;

-- Backfill: an org-wide subscription of a single-unit org becomes that unit's.
INSERT INTO public.unit_billing (org_id, unit_id, tier, status, billing_cycle, stripe_subscription_id,
                                 current_period_end, cancel_at_period_end, payment_due_since, created_at, updated_at)
SELECT b.org_id, u.id,
       CASE WHEN b.tier = 'max' THEN 'max' ELSE 'pro' END,
       b.status, b.billing_cycle, b.stripe_subscription_id, b.current_period_end, b.cancel_at_period_end,
       CASE WHEN b.status IN ('active', 'trialing') THEN NULL ELSE coalesce(b.payment_due_since, now()) END,
       b.created_at, now()
FROM public.org_billing b
JOIN public.units u ON u.org_id = b.org_id AND u.archived_at IS NULL
WHERE b.stripe_subscription_id IS NOT NULL
  AND b.status IN ('active', 'trialing', 'past_due')
  AND (SELECT count(*) FROM public.units a WHERE a.org_id = b.org_id AND a.archived_at IS NULL) = 1;

-- Backfill: every unit of a multi-unit org without a subscription owes a
-- payment, keeping the grace period the org already had.
INSERT INTO public.unit_billing (org_id, unit_id, status, payment_due_since)
SELECT u.org_id, u.id, 'incomplete', coalesce(b.payment_due_since, now())
FROM public.units u
LEFT JOIN public.org_billing b ON b.org_id = u.org_id
WHERE u.archived_at IS NULL
  AND (SELECT count(*) FROM public.units a WHERE a.org_id = u.org_id AND a.archived_at IS NULL) >= 2
ON CONFLICT (org_id, unit_id) DO NOTHING;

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

  INSERT INTO public.memberships (org_id, id, user_id, role, status, invited_by, joined_at, permissions, updated_at)
  VALUES (new_org, new_org || '_' || caller, caller, 'owner', 'active', NULL, now(),
          private.default_permissions('owner'), now());

  UPDATE public.users SET current_org_id = new_org, updated_at = now() WHERE uid = caller;
  RETURN new_org;
END
$function$;
