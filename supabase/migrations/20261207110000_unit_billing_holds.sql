-- Units whose Pro billing has not started yet (e.g. still being onboarded).
-- A held unit is not counted in the Stripe subscription quantity. Only the
-- service role writes here, so an org can never exempt its own units.
CREATE TABLE public.unit_billing_holds (
    org_id text NOT NULL,
    unit_id text NOT NULL,
    reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT unit_billing_holds_pkey PRIMARY KEY (org_id, unit_id),
    CONSTRAINT unit_billing_holds_unit_fk FOREIGN KEY (org_id, unit_id)
        REFERENCES public.units(org_id, id) ON DELETE CASCADE
);

ALTER TABLE public.unit_billing_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unit_billing_holds FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.unit_billing_holds FROM anon, authenticated;
GRANT SELECT ON public.unit_billing_holds TO authenticated;
CREATE POLICY "unit_billing_holds: members read" ON public.unit_billing_holds
    FOR SELECT TO authenticated USING (private.is_member(org_id));
