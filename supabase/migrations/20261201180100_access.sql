-- Access model (ADR 0021): every request runs as `anon` or `authenticated`
-- through the Data API; RLS decides rows from the verified JWT. The app keeps
-- its own checks, but the database is the boundary: a user calling PostgREST
-- directly gets exactly what these policies allow.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO anon, authenticated;

-- App identity: accounts migrated from Firebase carry their legacy uid in
-- app_metadata (written only by the service role); new accounts use auth.uid().
CREATE FUNCTION private.current_uid() RETURNS text
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce(auth.jwt() -> 'app_metadata' ->> 'oilio_uid', auth.uid()::text)
$$;

CREATE FUNCTION private.membership(org text) RETURNS public.memberships
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT m.* FROM public.memberships m
  WHERE m.org_id = org AND m.user_id = private.current_uid() AND m.status = 'active'
$$;

CREATE FUNCTION private.is_member(org text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT (private.membership(org)).org_id IS NOT NULL
$$;

CREATE FUNCTION private.is_manager(org text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce((private.membership(org)).role IN ('owner', 'manager'), false)
$$;

CREATE FUNCTION private.is_owner(org text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce((private.membership(org)).role = 'owner', false)
$$;

-- The owner holds every permission; everyone else holds what the
-- membership grants (memberships.permissions, the same flags the UI shows).
CREATE FUNCTION private.can(org text, permission text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT coalesce(
    (private.membership(org)).role = 'owner'
      OR ((private.membership(org)).permissions ->> permission)::boolean,
    false)
$$;

-- Users visible to the caller: themselves, and anyone sharing one of their
-- orgs (team members and the org's customers).
CREATE FUNCTION private.shares_org(subject text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships me
    WHERE me.user_id = private.current_uid() AND me.status = 'active'
      AND (
        EXISTS (SELECT 1 FROM public.memberships m WHERE m.org_id = me.org_id AND m.user_id = subject)
        OR EXISTS (SELECT 1 FROM public.customers c WHERE c.org_id = me.org_id AND c.user_id = subject)
      )
  )
$$;

REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA private TO anon, authenticated;

-- Nothing in public is reachable without an explicit grant.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO service_role;


-- agenda_blocks
ALTER TABLE public.agenda_blocks FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agenda_blocks TO authenticated;
CREATE POLICY "agenda_blocks: members read" ON public.agenda_blocks FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "agenda_blocks: write" ON public.agenda_blocks FOR INSERT TO authenticated WITH CHECK (private.is_member(org_id));
CREATE POLICY "agenda_blocks: update" ON public.agenda_blocks FOR UPDATE TO authenticated USING (private.is_member(org_id)) WITH CHECK (private.is_member(org_id));
CREATE POLICY "agenda_blocks: delete" ON public.agenda_blocks FOR DELETE TO authenticated USING (private.is_member(org_id));

-- appointments
ALTER TABLE public.appointments FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.appointments TO authenticated;
CREATE POLICY "appointments: members read" ON public.appointments FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "appointments: write" ON public.appointments FOR INSERT TO authenticated WITH CHECK (private.is_member(org_id));
CREATE POLICY "appointments: update" ON public.appointments FOR UPDATE TO authenticated USING (private.is_member(org_id)) WITH CHECK (private.is_member(org_id));
CREATE POLICY "appointments: delete" ON public.appointments FOR DELETE TO authenticated USING (private.is_member(org_id));

-- cash_movements
ALTER TABLE public.cash_movements FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cash_movements TO authenticated;
CREATE POLICY "cash_movements: members read" ON public.cash_movements FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "cash_movements: write" ON public.cash_movements FOR INSERT TO authenticated WITH CHECK (private.is_member(org_id));
CREATE POLICY "cash_movements: update" ON public.cash_movements FOR UPDATE TO authenticated USING (private.is_member(org_id)) WITH CHECK (private.is_member(org_id));
CREATE POLICY "cash_movements: delete" ON public.cash_movements FOR DELETE TO authenticated USING (private.is_member(org_id));

-- orders
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.orders TO authenticated;
CREATE POLICY "orders: members read" ON public.orders FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "orders: write" ON public.orders FOR INSERT TO authenticated WITH CHECK (private.is_member(org_id));
CREATE POLICY "orders: update" ON public.orders FOR UPDATE TO authenticated USING (private.is_member(org_id)) WITH CHECK (private.is_member(org_id));
CREATE POLICY "orders: delete" ON public.orders FOR DELETE TO authenticated USING (private.is_member(org_id));

-- notifications
ALTER TABLE public.notifications FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO authenticated;
CREATE POLICY "notifications: members read" ON public.notifications FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "notifications: write" ON public.notifications FOR INSERT TO authenticated WITH CHECK (private.is_member(org_id));
CREATE POLICY "notifications: update" ON public.notifications FOR UPDATE TO authenticated USING (private.is_member(org_id)) WITH CHECK (private.is_member(org_id));
CREATE POLICY "notifications: delete" ON public.notifications FOR DELETE TO authenticated USING (private.is_member(org_id));

-- customers
ALTER TABLE public.customers FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customers TO authenticated;
CREATE POLICY "customers: members read" ON public.customers FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "customers: write" ON public.customers FOR INSERT TO authenticated WITH CHECK (private.is_member(org_id));
CREATE POLICY "customers: update" ON public.customers FOR UPDATE TO authenticated USING (private.is_member(org_id)) WITH CHECK (private.is_member(org_id));
CREATE POLICY "customers: delete" ON public.customers FOR DELETE TO authenticated USING (private.is_member(org_id));

-- categories
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories TO authenticated;
CREATE POLICY "categories: members read" ON public.categories FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "categories: write" ON public.categories FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canManageCatalog'));
CREATE POLICY "categories: update" ON public.categories FOR UPDATE TO authenticated USING (private.can(org_id, 'canManageCatalog')) WITH CHECK (private.can(org_id, 'canManageCatalog'));
CREATE POLICY "categories: delete" ON public.categories FOR DELETE TO authenticated USING (private.can(org_id, 'canManageCatalog'));

-- catalog_items
ALTER TABLE public.catalog_items FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.catalog_items TO authenticated;
CREATE POLICY "catalog_items: members read" ON public.catalog_items FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "catalog_items: write" ON public.catalog_items FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canManageCatalog'));
CREATE POLICY "catalog_items: update" ON public.catalog_items FOR UPDATE TO authenticated USING (private.can(org_id, 'canManageCatalog')) WITH CHECK (private.can(org_id, 'canManageCatalog'));
CREATE POLICY "catalog_items: delete" ON public.catalog_items FOR DELETE TO authenticated USING (private.can(org_id, 'canManageCatalog'));

-- catalog_item_units
ALTER TABLE public.catalog_item_units FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.catalog_item_units TO authenticated;
CREATE POLICY "catalog_item_units: members read" ON public.catalog_item_units FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "catalog_item_units: write" ON public.catalog_item_units FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canManageCatalog'));
CREATE POLICY "catalog_item_units: update" ON public.catalog_item_units FOR UPDATE TO authenticated USING (private.can(org_id, 'canManageCatalog')) WITH CHECK (private.can(org_id, 'canManageCatalog'));
CREATE POLICY "catalog_item_units: delete" ON public.catalog_item_units FOR DELETE TO authenticated USING (private.can(org_id, 'canManageCatalog'));

-- commissions
ALTER TABLE public.commissions FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.commissions TO authenticated;
CREATE POLICY "commissions: members read" ON public.commissions FOR SELECT TO authenticated USING (private.can(org_id, 'canViewFinancials') OR attributed_user_id = private.current_uid());
CREATE POLICY "commissions: write" ON public.commissions FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canViewFinancials'));
CREATE POLICY "commissions: update" ON public.commissions FOR UPDATE TO authenticated USING (private.can(org_id, 'canViewFinancials')) WITH CHECK (private.can(org_id, 'canViewFinancials'));
CREATE POLICY "commissions: delete" ON public.commissions FOR DELETE TO authenticated USING (private.can(org_id, 'canViewFinancials'));

-- charges
ALTER TABLE public.charges FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.charges TO authenticated;
CREATE POLICY "charges: members read" ON public.charges FOR SELECT TO authenticated USING (private.can(org_id, 'canViewFinancials') OR private.can(org_id, 'canManageSubscriptions'));
CREATE POLICY "charges: write" ON public.charges FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canManageSubscriptions'));
CREATE POLICY "charges: update" ON public.charges FOR UPDATE TO authenticated USING (private.can(org_id, 'canManageSubscriptions')) WITH CHECK (private.can(org_id, 'canManageSubscriptions'));
CREATE POLICY "charges: delete" ON public.charges FOR DELETE TO authenticated USING (private.can(org_id, 'canManageSubscriptions'));

-- subscriptions
ALTER TABLE public.subscriptions FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscriptions TO authenticated;
CREATE POLICY "subscriptions: members read" ON public.subscriptions FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "subscriptions: write" ON public.subscriptions FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canManageSubscriptions'));
CREATE POLICY "subscriptions: update" ON public.subscriptions FOR UPDATE TO authenticated USING (private.can(org_id, 'canManageSubscriptions')) WITH CHECK (private.can(org_id, 'canManageSubscriptions'));
CREATE POLICY "subscriptions: delete" ON public.subscriptions FOR DELETE TO authenticated USING (private.can(org_id, 'canManageSubscriptions'));

-- subscription_plans
ALTER TABLE public.subscription_plans FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subscription_plans TO authenticated;
CREATE POLICY "subscription_plans: members read" ON public.subscription_plans FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "subscription_plans: write" ON public.subscription_plans FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canManagePlans'));
CREATE POLICY "subscription_plans: update" ON public.subscription_plans FOR UPDATE TO authenticated USING (private.can(org_id, 'canManagePlans')) WITH CHECK (private.can(org_id, 'canManagePlans'));
CREATE POLICY "subscription_plans: delete" ON public.subscription_plans FOR DELETE TO authenticated USING (private.can(org_id, 'canManagePlans'));

-- plan_included_items
ALTER TABLE public.plan_included_items FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_included_items TO authenticated;
CREATE POLICY "plan_included_items: members read" ON public.plan_included_items FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "plan_included_items: write" ON public.plan_included_items FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canManagePlans'));
CREATE POLICY "plan_included_items: update" ON public.plan_included_items FOR UPDATE TO authenticated USING (private.can(org_id, 'canManagePlans')) WITH CHECK (private.can(org_id, 'canManagePlans'));
CREATE POLICY "plan_included_items: delete" ON public.plan_included_items FOR DELETE TO authenticated USING (private.can(org_id, 'canManagePlans'));

-- plan_included_categories
ALTER TABLE public.plan_included_categories FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_included_categories TO authenticated;
CREATE POLICY "plan_included_categories: members read" ON public.plan_included_categories FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "plan_included_categories: write" ON public.plan_included_categories FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canManagePlans'));
CREATE POLICY "plan_included_categories: update" ON public.plan_included_categories FOR UPDATE TO authenticated USING (private.can(org_id, 'canManagePlans')) WITH CHECK (private.can(org_id, 'canManagePlans'));
CREATE POLICY "plan_included_categories: delete" ON public.plan_included_categories FOR DELETE TO authenticated USING (private.can(org_id, 'canManagePlans'));

-- plan_unit_allowlist
ALTER TABLE public.plan_unit_allowlist FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_unit_allowlist TO authenticated;
CREATE POLICY "plan_unit_allowlist: members read" ON public.plan_unit_allowlist FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "plan_unit_allowlist: write" ON public.plan_unit_allowlist FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canManagePlans'));
CREATE POLICY "plan_unit_allowlist: update" ON public.plan_unit_allowlist FOR UPDATE TO authenticated USING (private.can(org_id, 'canManagePlans')) WITH CHECK (private.can(org_id, 'canManagePlans'));
CREATE POLICY "plan_unit_allowlist: delete" ON public.plan_unit_allowlist FOR DELETE TO authenticated USING (private.can(org_id, 'canManagePlans'));

-- fixed_costs
ALTER TABLE public.fixed_costs FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fixed_costs TO authenticated;
CREATE POLICY "fixed_costs: members read" ON public.fixed_costs FOR SELECT TO authenticated USING (private.can(org_id, 'canViewFinancials'));
CREATE POLICY "fixed_costs: write" ON public.fixed_costs FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canViewFinancials'));
CREATE POLICY "fixed_costs: update" ON public.fixed_costs FOR UPDATE TO authenticated USING (private.can(org_id, 'canViewFinancials')) WITH CHECK (private.can(org_id, 'canViewFinancials'));
CREATE POLICY "fixed_costs: delete" ON public.fixed_costs FOR DELETE TO authenticated USING (private.can(org_id, 'canViewFinancials'));

-- fixed_cost_overrides
ALTER TABLE public.fixed_cost_overrides FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fixed_cost_overrides TO authenticated;
CREATE POLICY "fixed_cost_overrides: members read" ON public.fixed_cost_overrides FOR SELECT TO authenticated USING (private.can(org_id, 'canViewFinancials'));
CREATE POLICY "fixed_cost_overrides: write" ON public.fixed_cost_overrides FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canViewFinancials'));
CREATE POLICY "fixed_cost_overrides: update" ON public.fixed_cost_overrides FOR UPDATE TO authenticated USING (private.can(org_id, 'canViewFinancials')) WITH CHECK (private.can(org_id, 'canViewFinancials'));
CREATE POLICY "fixed_cost_overrides: delete" ON public.fixed_cost_overrides FOR DELETE TO authenticated USING (private.can(org_id, 'canViewFinancials'));

-- goals
ALTER TABLE public.goals FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.goals TO authenticated;
CREATE POLICY "goals: members read" ON public.goals FOR SELECT TO authenticated USING (private.can(org_id, 'canViewFinancials'));
CREATE POLICY "goals: write" ON public.goals FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canViewFinancials'));
CREATE POLICY "goals: update" ON public.goals FOR UPDATE TO authenticated USING (private.can(org_id, 'canViewFinancials')) WITH CHECK (private.can(org_id, 'canViewFinancials'));
CREATE POLICY "goals: delete" ON public.goals FOR DELETE TO authenticated USING (private.can(org_id, 'canViewFinancials'));

-- invites
ALTER TABLE public.invites FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invites TO authenticated;
CREATE POLICY "invites: members read" ON public.invites FOR SELECT TO authenticated USING (private.can(org_id, 'canManageOperators'));
CREATE POLICY "invites: write" ON public.invites FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canManageOperators'));
CREATE POLICY "invites: update" ON public.invites FOR UPDATE TO authenticated USING (private.can(org_id, 'canManageOperators')) WITH CHECK (private.can(org_id, 'canManageOperators'));
CREATE POLICY "invites: delete" ON public.invites FOR DELETE TO authenticated USING (private.can(org_id, 'canManageOperators'));

-- member_operations
ALTER TABLE public.member_operations FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.member_operations TO authenticated;
CREATE POLICY "member_operations: members read" ON public.member_operations FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "member_operations: write" ON public.member_operations FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canManageOperators'));
CREATE POLICY "member_operations: update" ON public.member_operations FOR UPDATE TO authenticated USING (private.can(org_id, 'canManageOperators')) WITH CHECK (private.can(org_id, 'canManageOperators'));
CREATE POLICY "member_operations: delete" ON public.member_operations FOR DELETE TO authenticated USING (private.can(org_id, 'canManageOperators'));

-- member_operation_units
ALTER TABLE public.member_operation_units FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.member_operation_units TO authenticated;
CREATE POLICY "member_operation_units: members read" ON public.member_operation_units FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "member_operation_units: write" ON public.member_operation_units FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canManageOperators'));
CREATE POLICY "member_operation_units: update" ON public.member_operation_units FOR UPDATE TO authenticated USING (private.can(org_id, 'canManageOperators')) WITH CHECK (private.can(org_id, 'canManageOperators'));
CREATE POLICY "member_operation_units: delete" ON public.member_operation_units FOR DELETE TO authenticated USING (private.can(org_id, 'canManageOperators'));

-- member_operation_services
ALTER TABLE public.member_operation_services FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.member_operation_services TO authenticated;
CREATE POLICY "member_operation_services: members read" ON public.member_operation_services FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "member_operation_services: write" ON public.member_operation_services FOR INSERT TO authenticated WITH CHECK (private.can(org_id, 'canManageOperators'));
CREATE POLICY "member_operation_services: update" ON public.member_operation_services FOR UPDATE TO authenticated USING (private.can(org_id, 'canManageOperators')) WITH CHECK (private.can(org_id, 'canManageOperators'));
CREATE POLICY "member_operation_services: delete" ON public.member_operation_services FOR DELETE TO authenticated USING (private.can(org_id, 'canManageOperators'));

-- message_templates
ALTER TABLE public.message_templates FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.message_templates TO authenticated;
CREATE POLICY "message_templates: members read" ON public.message_templates FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "message_templates: write" ON public.message_templates FOR INSERT TO authenticated WITH CHECK (private.is_manager(org_id));
CREATE POLICY "message_templates: update" ON public.message_templates FOR UPDATE TO authenticated USING (private.is_manager(org_id)) WITH CHECK (private.is_manager(org_id));
CREATE POLICY "message_templates: delete" ON public.message_templates FOR DELETE TO authenticated USING (private.is_manager(org_id));

-- units
ALTER TABLE public.units FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.units TO authenticated;
CREATE POLICY "units: members read" ON public.units FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "units: write" ON public.units FOR INSERT TO authenticated WITH CHECK (private.is_manager(org_id));
CREATE POLICY "units: update" ON public.units FOR UPDATE TO authenticated USING (private.is_manager(org_id)) WITH CHECK (private.is_manager(org_id));
CREATE POLICY "units: delete" ON public.units FOR DELETE TO authenticated USING (private.is_manager(org_id));

-- org_billing
ALTER TABLE public.org_billing FORCE ROW LEVEL SECURITY;
GRANT SELECT ON public.org_billing TO authenticated;
CREATE POLICY "org_billing: members read" ON public.org_billing FOR SELECT TO authenticated USING (private.is_member(org_id));

-- Customers (self-booking clients) see and manage their own records.
CREATE POLICY "appointments: customer reads own" ON public.appointments FOR SELECT TO authenticated
  USING (customer_user_id = private.current_uid());
CREATE POLICY "appointments: customer books own" ON public.appointments FOR INSERT TO authenticated
  WITH CHECK (customer_user_id = private.current_uid() AND status = 'scheduled');
CREATE POLICY "appointments: customer cancels own" ON public.appointments FOR UPDATE TO authenticated
  USING (customer_user_id = private.current_uid())
  WITH CHECK (customer_user_id = private.current_uid() AND status IN ('scheduled', 'cancelled'));
CREATE POLICY "customers: customer reads own" ON public.customers FOR SELECT TO authenticated
  USING (user_id = private.current_uid());
CREATE POLICY "subscriptions: customer reads own" ON public.subscriptions FOR SELECT TO authenticated
  USING (customer_user_id = private.current_uid());
CREATE POLICY "charges: customer reads own" ON public.charges FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.subscriptions s
                 WHERE s.org_id = charges.org_id AND s.id = charges.subscription_id
                   AND s.customer_user_id = private.current_uid()));

-- memberships: the team is visible to its org; a user always sees their own.
-- Only the owner grants the owner role; nobody edits their own membership.
ALTER TABLE public.memberships FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.memberships TO authenticated;
CREATE POLICY "memberships: org reads" ON public.memberships FOR SELECT TO authenticated
  USING (private.is_member(org_id) OR user_id = private.current_uid());
CREATE POLICY "memberships: managed by operators admins" ON public.memberships FOR INSERT TO authenticated
  WITH CHECK (private.can(org_id, 'canManageOperators') AND (role <> 'owner' OR private.is_owner(org_id)));
CREATE POLICY "memberships: updated by operators admins" ON public.memberships FOR UPDATE TO authenticated
  USING (private.can(org_id, 'canManageOperators') AND user_id <> private.current_uid())
  WITH CHECK (private.can(org_id, 'canManageOperators') AND (role <> 'owner' OR private.is_owner(org_id)));
CREATE POLICY "memberships: removed by operators admins" ON public.memberships FOR DELETE TO authenticated
  USING (private.can(org_id, 'canManageOperators') AND user_id <> private.current_uid() AND role <> 'owner');

-- orgs: members read; managers edit; the public profile (self-booking page)
-- is readable by anyone through the columns granted to anon.
ALTER TABLE public.orgs FORCE ROW LEVEL SECURITY;
GRANT SELECT, UPDATE ON public.orgs TO authenticated;
GRANT SELECT (org_id, id, name, slug, vertical, website, branding) ON public.orgs TO anon;
CREATE POLICY "orgs: public profile" ON public.orgs FOR SELECT TO anon USING (true);
CREATE POLICY "orgs: members read" ON public.orgs FOR SELECT TO authenticated USING (private.is_member(org_id));
CREATE POLICY "orgs: managers edit" ON public.orgs FOR UPDATE TO authenticated
  USING (private.is_manager(org_id)) WITH CHECK (private.is_manager(org_id));

-- Public self-booking reads: visible units and catalog only.
GRANT SELECT (org_id, id, name, slug, timezone, agenda_mode, address, agenda, public_visible, archived_at)
  ON public.units TO anon;
CREATE POLICY "units: public when visible" ON public.units FOR SELECT TO anon
  USING (public_visible IS TRUE AND archived_at IS NULL);
GRANT SELECT (org_id, id, kind, name, category_id, price_cents, price_visibility, duration_minutes, unit_ids, public_visible, active, archived_at)
  ON public.catalog_items TO anon;
CREATE POLICY "catalog_items: public when visible" ON public.catalog_items FOR SELECT TO anon
  USING (public_visible AND active AND archived_at IS NULL);

-- users: a person's own row, plus people sharing an org (team, customers).
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON public.users TO authenticated;
CREATE POLICY "users: self and shared orgs read" ON public.users FOR SELECT TO authenticated
  USING (uid = private.current_uid() OR private.shares_org(uid));
CREATE POLICY "users: self creates" ON public.users FOR INSERT TO authenticated
  WITH CHECK (uid = private.current_uid());
CREATE POLICY "users: self edits" ON public.users FOR UPDATE TO authenticated
  USING (uid = private.current_uid()) WITH CHECK (uid = private.current_uid());

ALTER TABLE public.org_links FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON public.org_links TO authenticated;
CREATE POLICY "org_links: own" ON public.org_links FOR ALL TO authenticated
  USING (user_id = private.current_uid()) WITH CHECK (user_id = private.current_uid());

-- Shared product base (cross-org, no org_id by design).
GRANT SELECT, INSERT, UPDATE ON public.product TO authenticated;
CREATE POLICY "product: signed-in read" ON public.product FOR SELECT TO authenticated USING (true);
CREATE POLICY "product: signed-in contribute" ON public.product FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "product: signed-in update" ON public.product FOR UPDATE TO authenticated USING (true) WITH CHECK (true);

-- Funnel analytics: written by the signed-in actor, read by the org's managers.
GRANT INSERT ON public.client_funnel_events, public.member_funnel_events TO authenticated;
GRANT SELECT ON public.client_funnel_events, public.member_funnel_events TO authenticated;
CREATE POLICY "client_funnel_events: actor writes" ON public.client_funnel_events FOR INSERT TO authenticated
  WITH CHECK (actor_id IS NULL OR actor_id = private.current_uid());
CREATE POLICY "client_funnel_events: managers read" ON public.client_funnel_events FOR SELECT TO authenticated
  USING (private.is_manager(org_id));
CREATE POLICY "member_funnel_events: actor writes" ON public.member_funnel_events FOR INSERT TO authenticated
  WITH CHECK (actor_id IS NULL OR actor_id = private.current_uid());
CREATE POLICY "member_funnel_events: managers read" ON public.member_funnel_events FOR SELECT TO authenticated
  USING (private.is_manager(org_id));

-- stripe_webhook_events and org_billing_stripe_index: service role only (no grants).
