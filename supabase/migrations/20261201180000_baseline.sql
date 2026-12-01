-- oilio baseline (2026-12-01): traditional state tables read and written
-- through the Supabase Data API (docs/decisions/0021-native-data-api.md).
-- No event store: every table is the source of truth for its own state.
-- PII lives in the owning row and is anonymized in place (LGPD).

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

CREATE TYPE public.product_source AS ENUM (
    'official',
    'external',
    'org-contributed'
);

CREATE TABLE public.agenda_blocks (
    org_id text NOT NULL,
    id text NOT NULL,
    unit_id text NOT NULL,
    kind text NOT NULL,
    member_operation_id text,
    block jsonb NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    member_id text,
    CONSTRAINT agenda_blocks_kind_check CHECK ((kind = ANY (ARRAY['recurring'::text, 'one_off'::text]))),
    CONSTRAINT agenda_blocks_unit_id_nonempty CHECK ((char_length(btrim(unit_id)) > 0))
);

ALTER TABLE ONLY public.agenda_blocks FORCE ROW LEVEL SECURITY;

CREATE TABLE public.appointments (
    org_id text NOT NULL,
    id text NOT NULL,
    unit_id text NOT NULL,
    member_operation_id text NOT NULL,
    customer_id text NOT NULL,
    service_id text NOT NULL,
    customer_user_id text NOT NULL,
    member_operator_user_id text,
    start_at timestamp with time zone NOT NULL,
    end_at timestamp with time zone NOT NULL,
    status text NOT NULL,
    service_price_cents_snapshot bigint NOT NULL,
    service_duration_minutes_snapshot bigint NOT NULL,
    commission_snapshot jsonb,
    cancellation_policy_snapshot jsonb,
    tracking jsonb,
    created_at text NOT NULL,
    updated_at text NOT NULL,
    member_id text NOT NULL,
    attribution jsonb,
    CONSTRAINT appointments_customer_user_id_nonempty CHECK ((char_length(btrim(customer_user_id)) > 0)),
    CONSTRAINT appointments_duration_snapshot_nonneg CHECK ((service_duration_minutes_snapshot >= 0)),
    CONSTRAINT appointments_price_snapshot_nonneg CHECK ((service_price_cents_snapshot >= 0)),
    CONSTRAINT appointments_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'completed'::text, 'cancelled'::text, 'no_show'::text])))
);

ALTER TABLE ONLY public.appointments FORCE ROW LEVEL SECURITY;

CREATE TABLE public.cash_movements (
    org_id text NOT NULL,
    id text NOT NULL,
    unit_id text NOT NULL,
    kind text NOT NULL,
    direction text NOT NULL,
    amount_cents bigint NOT NULL,
    payment_method text,
    order_id text,
    expense_category_id text,
    description text,
    recorded_by_uid text NOT NULL,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT cash_movements_amount_cents_nonneg CHECK ((amount_cents >= 0)),
    CONSTRAINT cash_movements_direction_check CHECK ((direction = ANY (ARRAY['in'::text, 'out'::text]))),
    CONSTRAINT cash_movements_kind_check CHECK ((kind = ANY (ARRAY['sale'::text, 'sale_reversal'::text, 'sangria'::text, 'suprimento'::text, 'despesa'::text]))),
    CONSTRAINT cash_movements_kind_shape CHECK ((((kind = 'sale'::text) AND (direction = 'in'::text) AND (order_id IS NOT NULL) AND (expense_category_id IS NULL)) OR ((kind = 'sale_reversal'::text) AND (direction = 'out'::text) AND (order_id IS NOT NULL) AND (expense_category_id IS NULL)) OR ((kind = 'despesa'::text) AND (direction = 'out'::text) AND (order_id IS NULL) AND (payment_method IS NULL)) OR ((kind = 'sangria'::text) AND (direction = 'out'::text) AND (order_id IS NULL) AND (payment_method IS NULL) AND (expense_category_id IS NULL)) OR ((kind = 'suprimento'::text) AND (direction = 'in'::text) AND (order_id IS NULL) AND (payment_method IS NULL) AND (expense_category_id IS NULL)))),
    CONSTRAINT cash_movements_recorded_by_uid_nonempty CHECK ((char_length(btrim(recorded_by_uid)) > 0))
);

ALTER TABLE ONLY public.cash_movements FORCE ROW LEVEL SECURITY;

CREATE TABLE public.catalog_item_units (
    org_id text NOT NULL,
    catalog_item_id text NOT NULL,
    unit_id text NOT NULL
);

ALTER TABLE ONLY public.catalog_item_units FORCE ROW LEVEL SECURITY;

CREATE TABLE public.catalog_items (
    org_id text NOT NULL,
    id text NOT NULL,
    kind text NOT NULL,
    name text NOT NULL,
    category_id text,
    price_cents bigint NOT NULL,
    price_visibility text NOT NULL,
    active boolean NOT NULL,
    archived_at timestamp with time zone,
    duration_minutes bigint,
    sku text,
    stock bigint,
    gtin14 text,
    reconciliation_pending boolean,
    reconciliation_last_attempt timestamp with time zone,
    commission jsonb,
    unit_ids jsonb NOT NULL,
    unit_overrides jsonb,
    required_resources jsonb,
    public_visible boolean NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT catalog_items_kind_check CHECK ((kind = ANY (ARRAY['service'::text, 'product'::text]))),
    CONSTRAINT catalog_items_kind_shape CHECK ((((kind = 'service'::text) AND (duration_minutes IS NOT NULL) AND (sku IS NULL) AND (stock IS NULL) AND (gtin14 IS NULL) AND (reconciliation_pending IS NULL) AND (reconciliation_last_attempt IS NULL)) OR ((kind = 'product'::text) AND (duration_minutes IS NULL) AND (stock IS NOT NULL)))),
    CONSTRAINT catalog_items_name_nonempty CHECK ((char_length(btrim(name)) > 0)),
    CONSTRAINT catalog_items_price_cents_nonneg CHECK ((price_cents >= 0)),
    CONSTRAINT catalog_items_price_visibility_check CHECK ((price_visibility = ANY (ARRAY['visible'::text, 'on_request'::text]))),
    CONSTRAINT catalog_items_unit_ids_nonempty CHECK ((jsonb_array_length(unit_ids) > 0))
);

ALTER TABLE ONLY public.catalog_items FORCE ROW LEVEL SECURITY;

CREATE TABLE public.categories (
    org_id text NOT NULL,
    id text NOT NULL,
    name text NOT NULL,
    icon text,
    color text,
    active boolean NOT NULL,
    archived_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT categories_name_nonempty CHECK ((char_length(btrim(name)) > 0))
);

ALTER TABLE ONLY public.categories FORCE ROW LEVEL SECURITY;

CREATE TABLE public.charges (
    org_id text NOT NULL,
    id text NOT NULL,
    unit_id text NOT NULL,
    subscription_id text NOT NULL,
    customer_id text NOT NULL,
    amount_cents bigint NOT NULL,
    period_start_at timestamp with time zone NOT NULL,
    period_end_at timestamp with time zone NOT NULL,
    due_date timestamp with time zone NOT NULL,
    status text NOT NULL,
    attempts bigint NOT NULL,
    paid_at timestamp with time zone,
    failed_at timestamp with time zone,
    failure_reason text,
    last_actor_uid text,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    refunded_at timestamp with time zone,
    CONSTRAINT charges_amount_cents_nonneg CHECK ((amount_cents >= 0)),
    CONSTRAINT charges_attempts_nonneg CHECK ((attempts >= 0)),
    CONSTRAINT charges_paid_requires_paid_at CHECK (((status <> 'paid'::text) OR (paid_at IS NOT NULL))),
    CONSTRAINT charges_refunded_requires_refunded_at CHECK (((status <> 'refunded'::text) OR (refunded_at IS NOT NULL))),
    CONSTRAINT charges_status_check CHECK ((status = ANY (ARRAY['scheduled'::text, 'paid'::text, 'failed'::text, 'recovering'::text, 'refunded'::text, 'cancelled'::text])))
);

ALTER TABLE ONLY public.charges FORCE ROW LEVEL SECURITY;

CREATE TABLE public.client_funnel_events (
    id bigint NOT NULL,
    event text NOT NULL,
    org_id text NOT NULL,
    unit_id text,
    actor_id text,
    customer_id text,
    intent text,
    source text,
    medium text,
    campaign text,
    from_invite text,
    fields_filled jsonb,
    ts timestamp with time zone NOT NULL,
    CONSTRAINT client_funnel_events_event_check CHECK ((event = ANY (ARRAY['client_invite_issued'::text, 'client_invite_opened'::text, 'client_signed_in'::text, 'client_profile_completed'::text, 'appointment_created'::text]))),
    CONSTRAINT client_funnel_events_intent_check CHECK (((intent IS NULL) OR (intent = ANY (ARRAY['signup'::text, 'booking'::text]))))
);

ALTER TABLE public.client_funnel_events ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.client_funnel_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.commissions (
    org_id text NOT NULL,
    id text NOT NULL,
    order_id text NOT NULL,
    order_item_id text NOT NULL,
    attributed_user_id text NOT NULL,
    attributed_member_name text NOT NULL,
    item_kind text NOT NULL,
    item_name text NOT NULL,
    item_total_cents bigint NOT NULL,
    commission_kind text NOT NULL,
    commission_value bigint NOT NULL,
    amount_cents bigint NOT NULL,
    liquidation_status text NOT NULL,
    paid_at timestamp with time zone,
    payment_proof text,
    created_at timestamp with time zone NOT NULL,
    CONSTRAINT commissions_amount_cents_nonneg CHECK ((amount_cents >= 0)),
    CONSTRAINT commissions_attributed_user_id_nonempty CHECK ((char_length(btrim(attributed_user_id)) > 0)),
    CONSTRAINT commissions_commission_kind_check CHECK ((commission_kind = ANY (ARRAY['percentage'::text, 'fixed'::text]))),
    CONSTRAINT commissions_item_kind_check CHECK ((item_kind = ANY (ARRAY['service'::text, 'product'::text]))),
    CONSTRAINT commissions_item_name_nonempty CHECK ((char_length(btrim(item_name)) > 0)),
    CONSTRAINT commissions_item_total_cents_nonneg CHECK ((item_total_cents >= 0)),
    CONSTRAINT commissions_liquidation_status_check CHECK ((liquidation_status = ANY (ARRAY['pendente'::text, 'pago'::text]))),
    CONSTRAINT commissions_order_item_id_nonempty CHECK ((char_length(btrim(order_item_id)) > 0)),
    CONSTRAINT commissions_paid_at_iff_pago CHECK (((liquidation_status = 'pago'::text) = (paid_at IS NOT NULL)))
);

ALTER TABLE ONLY public.commissions FORCE ROW LEVEL SECURITY;

CREATE TABLE public.customers (
    org_id text NOT NULL,
    id text NOT NULL,
    user_id text NOT NULL,
    archived_at timestamp with time zone,
    deactivated_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    acquisition jsonb,
    CONSTRAINT customers_user_id_nonempty CHECK ((char_length(btrim(user_id)) > 0))
);

ALTER TABLE ONLY public.customers FORCE ROW LEVEL SECURITY;

CREATE TABLE public.fixed_cost_overrides (
    org_id text NOT NULL,
    id text NOT NULL,
    unit_id text NOT NULL,
    series_id text NOT NULL,
    month text NOT NULL,
    amount_cents bigint NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT fixed_cost_overrides_amount_cents_positive CHECK ((amount_cents >= 1)),
    CONSTRAINT fixed_cost_overrides_month_shape CHECK ((month ~ '^[0-9]{4}-[0-9]{2}$'::text)),
    CONSTRAINT fixed_cost_overrides_series_id_nonempty CHECK ((char_length(btrim(series_id)) > 0)),
    CONSTRAINT fixed_cost_overrides_unit_id_nonempty CHECK ((char_length(btrim(unit_id)) > 0))
);

ALTER TABLE ONLY public.fixed_cost_overrides FORCE ROW LEVEL SECURITY;

CREATE TABLE public.fixed_costs (
    org_id text NOT NULL,
    id text NOT NULL,
    unit_id text NOT NULL,
    series_id text NOT NULL,
    name text NOT NULL,
    category text NOT NULL,
    amount_cents bigint NOT NULL,
    effective_from timestamp with time zone NOT NULL,
    effective_to timestamp with time zone,
    archived_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT fixed_costs_amount_cents_positive CHECK ((amount_cents >= 1)),
    CONSTRAINT fixed_costs_category_check CHECK ((category = ANY (ARRAY['expense_commercial'::text, 'expense_admin'::text, 'expense_financial'::text]))),
    CONSTRAINT fixed_costs_name_nonempty CHECK ((char_length(btrim(name)) > 0)),
    CONSTRAINT fixed_costs_series_id_nonempty CHECK ((char_length(btrim(series_id)) > 0)),
    CONSTRAINT fixed_costs_unit_id_nonempty CHECK ((char_length(btrim(unit_id)) > 0)),
    CONSTRAINT fixed_costs_vigencia_coherent CHECK (((effective_to IS NULL) OR (effective_from < effective_to)))
);

ALTER TABLE ONLY public.fixed_costs FORCE ROW LEVEL SECURITY;

CREATE TABLE public.goals (
    org_id text NOT NULL,
    id text NOT NULL,
    unit_id text NOT NULL,
    period text NOT NULL,
    type text NOT NULL,
    target_cents bigint NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT goals_period_nonempty CHECK ((char_length(btrim(period)) > 0)),
    CONSTRAINT goals_target_cents_positive CHECK ((target_cents >= 1)),
    CONSTRAINT goals_type_check CHECK ((type = 'profit'::text)),
    CONSTRAINT goals_unit_id_nonempty CHECK ((char_length(btrim(unit_id)) > 0))
);

ALTER TABLE ONLY public.goals FORCE ROW LEVEL SECURITY;

CREATE TABLE public.invites (
    mobile text,
    org_id text NOT NULL,
    id text NOT NULL,
    role text NOT NULL,
    token_hash text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    status text NOT NULL,
    invited_by text NOT NULL,
    accepted_by_uid text,
    accepted_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT invites_acceptance_consistency CHECK ((((status = 'accepted'::text) AND (accepted_by_uid IS NOT NULL) AND (accepted_at IS NOT NULL)) OR ((status = 'pending'::text) AND (accepted_by_uid IS NULL) AND (accepted_at IS NULL)) OR (status = ANY (ARRAY['expired'::text, 'revoked'::text])))),
    CONSTRAINT invites_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'manager'::text, 'member_operator'::text, 'receptionist'::text]))),
    CONSTRAINT invites_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'expired'::text, 'revoked'::text]))),
    CONSTRAINT invites_mobile_br_format CHECK (mobile IS NULL OR mobile ~ '^55[0-9]{2}9[0-9]{8}$')
);

ALTER TABLE ONLY public.invites FORCE ROW LEVEL SECURITY;

CREATE TABLE public.member_funnel_events (
    id bigint NOT NULL,
    event text NOT NULL,
    org_id text NOT NULL,
    actor_id text,
    member_uid text,
    role text,
    ts timestamp with time zone NOT NULL,
    CONSTRAINT member_funnel_events_event_check CHECK ((event = ANY (ARRAY['member_invite_issued'::text, 'member_invite_opened'::text, 'member_invite_accepted'::text]))),
    CONSTRAINT member_funnel_events_role_check CHECK (((role IS NULL) OR (role = ANY (ARRAY['owner'::text, 'manager'::text, 'member_operator'::text, 'receptionist'::text]))))
);

ALTER TABLE public.member_funnel_events ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.member_funnel_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE public.member_operation_services (
    org_id text NOT NULL,
    member_operation_id text NOT NULL,
    service_id text NOT NULL
);

ALTER TABLE ONLY public.member_operation_services FORCE ROW LEVEL SECURITY;

CREATE TABLE public.member_operation_units (
    org_id text NOT NULL,
    member_operation_id text NOT NULL,
    unit_id text NOT NULL
);

ALTER TABLE ONLY public.member_operation_units FORCE ROW LEVEL SECURITY;

CREATE TABLE public.member_operations (
    tax_identity jsonb,
    org_id text NOT NULL,
    id text NOT NULL,
    user_id text NOT NULL,
    default_commission jsonb,
    unit_ids jsonb NOT NULL,
    catalog_service_ids jsonb NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    member_id text NOT NULL,
    CONSTRAINT member_operations_member_id_nonempty CHECK ((char_length(btrim(member_id)) > 0)),
    CONSTRAINT member_operations_user_id_nonempty CHECK ((char_length(btrim(user_id)) > 0))
);

ALTER TABLE ONLY public.member_operations FORCE ROW LEVEL SECURITY;

CREATE TABLE public.memberships (
    org_id text NOT NULL,
    id text NOT NULL,
    user_id text NOT NULL,
    role text NOT NULL,
    status text NOT NULL,
    rls_unit_scope text,
    invited_by text,
    joined_at timestamp with time zone NOT NULL,
    permissions jsonb NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT memberships_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'manager'::text, 'member_operator'::text, 'receptionist'::text]))),
    CONSTRAINT memberships_status_check CHECK ((status = ANY (ARRAY['active'::text, 'invited'::text, 'suspended'::text, 'revoked'::text]))),
    CONSTRAINT memberships_user_id_nonempty CHECK ((char_length(btrim(user_id)) > 0))
);

ALTER TABLE ONLY public.memberships FORCE ROW LEVEL SECURITY;

CREATE TABLE public.message_templates (
    org_id text NOT NULL,
    type text NOT NULL,
    body text,
    enabled boolean NOT NULL,
    last_actor_uid text,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT message_templates_type_nonempty CHECK ((char_length(btrim(type)) > 0))
);

ALTER TABLE ONLY public.message_templates FORCE ROW LEVEL SECURITY;

CREATE TABLE public.notifications (
    org_id text NOT NULL,
    id text NOT NULL,
    unit_id text NOT NULL,
    type text NOT NULL,
    source text NOT NULL,
    event_key text NOT NULL,
    customer_id text,
    appointment_id text,
    subscription_id text,
    read_at timestamp with time zone,
    dispatched_at timestamp with time zone,
    valid_until timestamp with time zone,
    snoozed_until timestamp with time zone,
    payload jsonb NOT NULL,
    dispatch jsonb,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    CONSTRAINT notifications_source_check CHECK ((source = ANY (ARRAY['cron'::text, 'event'::text]))),
    CONSTRAINT notifications_type_check CHECK ((type = ANY (ARRAY['birthday'::text, 'subscription_expiring_tomorrow'::text, 'subscription_expired'::text, 'subscription_overdue_followup'::text, 'order_stale'::text, 'cash_register_open'::text, 'new_customer'::text, 'payment_failure'::text]))),
    CONSTRAINT notifications_unit_id_nonempty CHECK ((char_length(btrim(unit_id)) > 0))
);

ALTER TABLE ONLY public.notifications FORCE ROW LEVEL SECURITY;

CREATE TABLE public.orders (
    org_id text NOT NULL,
    id text NOT NULL,
    unit_id text NOT NULL,
    customer_id text,
    appointment_id text,
    status text NOT NULL,
    closed_at timestamp with time zone,
    payment_method text,
    discount_cents bigint NOT NULL,
    subtotal_cents bigint NOT NULL,
    total_cents bigint NOT NULL,
    items jsonb NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT orders_discount_cents_nonneg CHECK ((discount_cents >= 0)),
    CONSTRAINT orders_payment_method_check CHECK (((payment_method IS NULL) OR (payment_method = ANY (ARRAY['cash'::text, 'credit_card'::text, 'debit_card'::text, 'pix'::text])))),
    CONSTRAINT orders_status_check CHECK ((status = ANY (ARRAY['open'::text, 'closed'::text, 'cancelled'::text]))),
    CONSTRAINT orders_status_shape CHECK ((((status = 'open'::text) AND (closed_at IS NULL) AND (payment_method IS NULL)) OR ((status = 'cancelled'::text) AND (closed_at IS NULL) AND (payment_method IS NULL)) OR ((status = 'closed'::text) AND (closed_at IS NOT NULL)))),
    CONSTRAINT orders_subtotal_cents_nonneg CHECK ((subtotal_cents >= 0)),
    CONSTRAINT orders_total_cents_nonneg CHECK ((total_cents >= 0))
);

ALTER TABLE ONLY public.orders FORCE ROW LEVEL SECURITY;

CREATE TABLE public.org_billing (
    org_id text NOT NULL,
    id text NOT NULL,
    tier text NOT NULL,
    status text NOT NULL,
    billing_cycle text,
    unit_quantity integer DEFAULT 1 NOT NULL,
    stripe_customer_id text,
    stripe_subscription_id text,
    current_period_end timestamp with time zone,
    cancel_at_period_end boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT org_billing_cycle_check CHECK (((billing_cycle IS NULL) OR (billing_cycle = ANY (ARRAY['monthly'::text, 'annual'::text])))),
    CONSTRAINT org_billing_status_check CHECK ((status = ANY (ARRAY['active'::text, 'trialing'::text, 'past_due'::text, 'canceled'::text, 'incomplete'::text]))),
    CONSTRAINT org_billing_tier_check CHECK ((tier = ANY (ARRAY['free'::text, 'pro'::text, 'advanced'::text]))),
    CONSTRAINT org_billing_unit_quantity_nonneg CHECK ((unit_quantity >= 0))
);

ALTER TABLE ONLY public.org_billing FORCE ROW LEVEL SECURITY;

CREATE TABLE public.org_billing_stripe_index (
    stripe_customer_id text NOT NULL,
    org_id text NOT NULL
);

CREATE TABLE public.org_links (
    user_id text NOT NULL,
    org_id text NOT NULL,
    linked_at timestamp with time zone NOT NULL
);

ALTER TABLE ONLY public.org_links FORCE ROW LEVEL SECURITY;

CREATE TABLE public.orgs (
    org_id text NOT NULL,
    id text NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    vertical text NOT NULL,
    website text,
    owner_user_id text NOT NULL,
    branding jsonb NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT orgs_name_nonempty CHECK ((char_length(btrim(name)) > 0)),
    CONSTRAINT orgs_owner_user_id_nonempty CHECK ((char_length(btrim(owner_user_id)) > 0)),
    CONSTRAINT orgs_slug_nonempty CHECK ((char_length(btrim(slug)) > 0)),
    CONSTRAINT orgs_vertical_check CHECK ((vertical = ANY (ARRAY['barbershop'::text, 'auto_wash'::text, 'auto_detailing'::text, 'other'::text])))
);

ALTER TABLE ONLY public.orgs FORCE ROW LEVEL SECURITY;

CREATE TABLE public.plan_included_categories (
    org_id text NOT NULL,
    plan_id text NOT NULL,
    category_id text NOT NULL
);

ALTER TABLE ONLY public.plan_included_categories FORCE ROW LEVEL SECURITY;

CREATE TABLE public.plan_included_items (
    org_id text NOT NULL,
    plan_id text NOT NULL,
    item_id text NOT NULL
);

ALTER TABLE ONLY public.plan_included_items FORCE ROW LEVEL SECURITY;

CREATE TABLE public.plan_unit_allowlist (
    org_id text NOT NULL,
    plan_id text NOT NULL,
    unit_id text NOT NULL
);

ALTER TABLE ONLY public.plan_unit_allowlist FORCE ROW LEVEL SECURITY;

CREATE TABLE public.product (
    gtin14 text NOT NULL,
    name text NOT NULL,
    description text,
    brand text,
    photo_url text,
    measures jsonb,
    ncm text,
    cest text,
    utrib text,
    category text,
    source public.product_source NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT product_gtin14_is_14_digits CHECK ((gtin14 ~ '^[0-9]{14}$'::text)),
    CONSTRAINT product_name_not_blank CHECK ((length(btrim(name)) > 0))
);

CREATE TABLE public.stripe_webhook_events (
    event_id text NOT NULL,
    processed_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.subscription_plans (
    org_id text NOT NULL,
    id text NOT NULL,
    name text NOT NULL,
    description text,
    price_cents bigint NOT NULL,
    billing_cycle text NOT NULL,
    active boolean NOT NULL,
    archived_at timestamp with time zone,
    usage_limit_kind text NOT NULL,
    usage_limit jsonb NOT NULL,
    included_item_ids jsonb NOT NULL,
    included_category_ids jsonb NOT NULL,
    unit_allowlist jsonb,
    allowed_time_scope jsonb,
    booking_limits jsonb,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT subscription_plans_billing_cycle_check CHECK ((billing_cycle = ANY (ARRAY['monthly'::text, 'quarterly'::text, 'semiannual'::text, 'annual'::text]))),
    CONSTRAINT subscription_plans_name_nonempty CHECK ((char_length(btrim(name)) > 0)),
    CONSTRAINT subscription_plans_price_cents_nonneg CHECK ((price_cents >= 0)),
    CONSTRAINT subscription_plans_usage_limit_kind_check CHECK ((usage_limit_kind = ANY (ARRAY['unlimited'::text, 'count'::text])))
);

ALTER TABLE ONLY public.subscription_plans FORCE ROW LEVEL SECURITY;

CREATE TABLE public.subscriptions (
    org_id text NOT NULL,
    id text NOT NULL,
    unit_id text NOT NULL,
    customer_id text NOT NULL,
    customer_user_id text,
    status text NOT NULL,
    billing_cycle text NOT NULL,
    cancel_at_period_end boolean NOT NULL,
    next_charge_date timestamp with time zone,
    past_due_cycles bigint NOT NULL,
    past_due_threshold bigint NOT NULL,
    cancellation_reason text,
    cancelled_at timestamp with time zone,
    plan jsonb NOT NULL,
    current_period jsonb NOT NULL,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT subscriptions_billing_cycle_check CHECK ((billing_cycle = ANY (ARRAY['monthly'::text, 'quarterly'::text, 'semiannual'::text, 'annual'::text]))),
    CONSTRAINT subscriptions_customer_user_id_nonempty CHECK (((customer_user_id IS NULL) OR (char_length(btrim(customer_user_id)) > 0))),
    CONSTRAINT subscriptions_past_due_cycles_nonneg CHECK ((past_due_cycles >= 0)),
    CONSTRAINT subscriptions_past_due_threshold_nonneg CHECK ((past_due_threshold >= 0)),
    CONSTRAINT subscriptions_status_check CHECK ((status = ANY (ARRAY['active'::text, 'past_due'::text, 'cancelled'::text, 'cancelled_for_non_payment'::text])))
);

ALTER TABLE ONLY public.subscriptions FORCE ROW LEVEL SECURITY;

CREATE TABLE public.units (
    mobile text,
    email text,
    tax_identity jsonb,
    org_id text NOT NULL,
    id text NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    timezone text NOT NULL,
    archived_at timestamp with time zone,
    agenda_mode text NOT NULL,
    fiscal_kind text NOT NULL,
    address jsonb NOT NULL,
    agenda jsonb NOT NULL,
    fiscal jsonb NOT NULL,
    public_visible boolean,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    CONSTRAINT units_address_complete CHECK (((char_length(btrim((address ->> 'postalCode'::text))) > 0) AND (char_length(btrim((address ->> 'state'::text))) > 0) AND (char_length(btrim((address ->> 'city'::text))) > 0) AND (char_length(btrim((address ->> 'neighborhood'::text))) > 0) AND (char_length(btrim((address ->> 'street'::text))) > 0))),
    CONSTRAINT units_agenda_mode_check CHECK ((agenda_mode = ANY (ARRAY['fixed'::text, 'always_open'::text, 'appointment'::text]))),
    CONSTRAINT units_company_taxid_nonempty CHECK (((fiscal_kind <> 'company'::text) OR (char_length(btrim((fiscal ->> 'taxId'::text))) > 0))),
    CONSTRAINT units_fiscal_kind_check CHECK ((fiscal_kind = ANY (ARRAY['informal'::text, 'company'::text]))),
    CONSTRAINT units_name_nonempty CHECK ((char_length(btrim(name)) > 0)),
    CONSTRAINT units_slug_nonempty CHECK ((char_length(btrim(slug)) > 0)),
    CONSTRAINT units_timezone_nonempty CHECK ((char_length(btrim(timezone)) > 0)),
    CONSTRAINT units_mobile_br_format CHECK (mobile IS NULL OR mobile ~ '^55[0-9]{2}9[0-9]{8}$')
);

ALTER TABLE ONLY public.units FORCE ROW LEVEL SECURITY;

CREATE TABLE public.users (
    uid text NOT NULL,
    email text,
    display_name text,
    avatar_url text,
    email_verified boolean NOT NULL,
    current_org_id text,
    mobile text,
    birth_date text,
    bio text,
    completion_completed boolean NOT NULL,
    claimed_at timestamp with time zone,
    terms_accepted_at timestamp with time zone,
    terms_version text,
    privacy_accepted_at timestamp with time zone,
    privacy_version text,
    anonymized_at timestamp with time zone,
    tax_identity jsonb,
    specialties jsonb,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    last_unit_ids jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT users_anonymized_pii_scrubbed CHECK (((anonymized_at IS NULL) OR ((mobile IS NULL) AND (birth_date IS NULL)))),
    CONSTRAINT users_completed_profile_complete CHECK (((completion_completed = false) OR (anonymized_at IS NOT NULL) OR ((mobile IS NOT NULL) AND (char_length(btrim(mobile)) > 0) AND (birth_date IS NOT NULL)))),
    CONSTRAINT users_mobile_br_format CHECK (((mobile IS NULL) OR (mobile ~ '^55[0-9]{2}9[0-9]{8}$'::text)))
);

ALTER TABLE ONLY public.agenda_blocks
    ADD CONSTRAINT agenda_blocks_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_no_double_book EXCLUDE USING gist (org_id WITH =, member_operation_id WITH =, tstzrange(start_at, end_at, '[)'::text) WITH &&) WHERE ((status = 'scheduled'::text));

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.cash_movements
    ADD CONSTRAINT cash_movements_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.catalog_item_units
    ADD CONSTRAINT catalog_item_units_org_id_catalog_item_id_unit_id_pk PRIMARY KEY (org_id, catalog_item_id, unit_id);

ALTER TABLE ONLY public.catalog_items
    ADD CONSTRAINT catalog_items_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.charges
    ADD CONSTRAINT charges_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.client_funnel_events
    ADD CONSTRAINT client_funnel_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.commissions
    ADD CONSTRAINT commissions_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.fixed_cost_overrides
    ADD CONSTRAINT fixed_cost_overrides_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.fixed_costs
    ADD CONSTRAINT fixed_costs_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.goals
    ADD CONSTRAINT goals_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.invites
    ADD CONSTRAINT invites_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.member_funnel_events
    ADD CONSTRAINT member_funnel_events_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.member_operation_services
    ADD CONSTRAINT member_operation_services_org_id_member_op_service_pk PRIMARY KEY (org_id, member_operation_id, service_id);

ALTER TABLE ONLY public.member_operation_units
    ADD CONSTRAINT member_operation_units_org_id_member_operation_id_unit_id_pk PRIMARY KEY (org_id, member_operation_id, unit_id);

ALTER TABLE ONLY public.member_operations
    ADD CONSTRAINT member_operations_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.message_templates
    ADD CONSTRAINT message_templates_pkey PRIMARY KEY (org_id, type);

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.org_billing
    ADD CONSTRAINT org_billing_pkey PRIMARY KEY (org_id);

ALTER TABLE ONLY public.org_billing_stripe_index
    ADD CONSTRAINT org_billing_stripe_index_pkey PRIMARY KEY (stripe_customer_id);

ALTER TABLE ONLY public.org_links
    ADD CONSTRAINT org_links_pkey PRIMARY KEY (user_id, org_id);

ALTER TABLE ONLY public.orgs
    ADD CONSTRAINT orgs_pkey PRIMARY KEY (org_id);

ALTER TABLE ONLY public.plan_included_categories
    ADD CONSTRAINT plan_included_categories_org_id_plan_id_category_id_pk PRIMARY KEY (org_id, plan_id, category_id);

ALTER TABLE ONLY public.plan_included_items
    ADD CONSTRAINT plan_included_items_org_id_plan_id_item_id_pk PRIMARY KEY (org_id, plan_id, item_id);

ALTER TABLE ONLY public.plan_unit_allowlist
    ADD CONSTRAINT plan_unit_allowlist_org_id_plan_id_unit_id_pk PRIMARY KEY (org_id, plan_id, unit_id);

ALTER TABLE ONLY public.product
    ADD CONSTRAINT product_pkey PRIMARY KEY (gtin14);

ALTER TABLE ONLY public.stripe_webhook_events
    ADD CONSTRAINT stripe_webhook_events_pkey PRIMARY KEY (event_id);

ALTER TABLE ONLY public.subscription_plans
    ADD CONSTRAINT subscription_plans_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.units
    ADD CONSTRAINT units_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (uid);

CREATE INDEX agenda_blocks_org_id_unit_id_idx ON public.agenda_blocks USING btree (org_id, unit_id);

CREATE INDEX appointments_org_id_member_id_idx ON public.appointments USING btree (org_id, member_id);

CREATE INDEX appointments_org_id_member_operation_idx ON public.appointments USING btree (org_id, member_operation_id);

CREATE INDEX appointments_org_id_unit_id_start_idx ON public.appointments USING btree (org_id, unit_id, start_at);

CREATE INDEX cash_movements_org_id_created_at_idx ON public.cash_movements USING btree (org_id, created_at);

CREATE INDEX cash_movements_org_id_order_idx ON public.cash_movements USING btree (org_id, order_id);

CREATE INDEX catalog_item_units_org_id_unit_id_idx ON public.catalog_item_units USING btree (org_id, unit_id);

CREATE INDEX catalog_items_org_id_active_idx ON public.catalog_items USING btree (org_id, active);

CREATE INDEX catalog_items_org_id_name_idx ON public.catalog_items USING btree (org_id, name);

CREATE INDEX categories_org_id_name_idx ON public.categories USING btree (org_id, name);

CREATE INDEX charges_org_id_status_idx ON public.charges USING btree (org_id, status);

CREATE INDEX charges_org_id_subscription_idx ON public.charges USING btree (org_id, subscription_id);

CREATE INDEX client_funnel_events_event_ts_idx ON public.client_funnel_events USING btree (event, ts);

CREATE INDEX client_funnel_events_org_id_ts_idx ON public.client_funnel_events USING btree (org_id, ts);

CREATE INDEX commissions_org_id_attributed_user_idx ON public.commissions USING btree (org_id, attributed_user_id);

CREATE INDEX commissions_org_id_order_idx ON public.commissions USING btree (org_id, order_id);

CREATE INDEX customers_org_id_user_id_idx ON public.customers USING btree (org_id, user_id);

CREATE INDEX fixed_cost_overrides_org_id_unit_id_idx ON public.fixed_cost_overrides USING btree (org_id, unit_id);

CREATE UNIQUE INDEX fixed_cost_overrides_org_series_month_uq ON public.fixed_cost_overrides USING btree (org_id, series_id, month);

CREATE INDEX fixed_costs_org_id_series_id_idx ON public.fixed_costs USING btree (org_id, series_id);

CREATE INDEX fixed_costs_org_id_unit_id_idx ON public.fixed_costs USING btree (org_id, unit_id);

CREATE INDEX goals_org_id_unit_id_idx ON public.goals USING btree (org_id, unit_id);

CREATE INDEX invites_org_id_status_idx ON public.invites USING btree (org_id, status);

CREATE INDEX member_funnel_events_event_ts_idx ON public.member_funnel_events USING btree (event, ts);

CREATE INDEX member_funnel_events_org_id_ts_idx ON public.member_funnel_events USING btree (org_id, ts);

CREATE INDEX member_operation_services_org_id_service_id_idx ON public.member_operation_services USING btree (org_id, service_id);

CREATE INDEX member_operation_units_org_id_unit_id_idx ON public.member_operation_units USING btree (org_id, unit_id);

CREATE INDEX member_operations_org_id_member_id_idx ON public.member_operations USING btree (org_id, member_id);

CREATE INDEX member_operations_org_id_user_id_idx ON public.member_operations USING btree (org_id, user_id);

CREATE INDEX memberships_org_id_user_id_idx ON public.memberships USING btree (org_id, user_id);

CREATE INDEX memberships_user_id_idx ON public.memberships USING btree (user_id);

CREATE INDEX message_templates_org_id_type_idx ON public.message_templates USING btree (org_id, type);

CREATE INDEX notifications_org_id_event_key_idx ON public.notifications USING btree (org_id, event_key);

CREATE INDEX notifications_org_id_unit_id_idx ON public.notifications USING btree (org_id, unit_id);

CREATE INDEX orders_org_id_appointment_idx ON public.orders USING btree (org_id, appointment_id);

CREATE INDEX orders_org_id_status_idx ON public.orders USING btree (org_id, status);

CREATE UNIQUE INDEX org_billing_stripe_customer_idx ON public.org_billing USING btree (stripe_customer_id) WHERE (stripe_customer_id IS NOT NULL);

CREATE UNIQUE INDEX org_billing_stripe_subscription_idx ON public.org_billing USING btree (stripe_subscription_id) WHERE (stripe_subscription_id IS NOT NULL);

CREATE INDEX org_links_user_id_idx ON public.org_links USING btree (user_id);

CREATE INDEX orgs_slug_idx ON public.orgs USING btree (slug);

CREATE INDEX plan_included_categories_org_id_category_id_idx ON public.plan_included_categories USING btree (org_id, category_id);

CREATE INDEX plan_included_items_org_id_item_id_idx ON public.plan_included_items USING btree (org_id, item_id);

CREATE INDEX plan_unit_allowlist_org_id_unit_id_idx ON public.plan_unit_allowlist USING btree (org_id, unit_id);

CREATE INDEX product_name_trgm_idx ON public.product USING gin (name extensions.gin_trgm_ops);

CREATE INDEX subscription_plans_org_id_name_idx ON public.subscription_plans USING btree (org_id, name);

CREATE INDEX subscriptions_org_id_customer_idx ON public.subscriptions USING btree (org_id, customer_id);

CREATE INDEX subscriptions_org_id_status_idx ON public.subscriptions USING btree (org_id, status);

CREATE INDEX units_org_id_name_idx ON public.units USING btree (org_id, name);

CREATE INDEX units_org_id_slug_idx ON public.units USING btree (org_id, slug);

CREATE INDEX users_email_idx ON public.users USING btree (email);

CREATE UNIQUE INDEX users_mobile_unique ON public.users USING btree (mobile) WHERE (mobile IS NOT NULL);

ALTER TABLE ONLY public.agenda_blocks
    ADD CONSTRAINT agenda_blocks_member_id_fk FOREIGN KEY (org_id, member_id) REFERENCES public.memberships(org_id, id) ON DELETE SET NULL (member_id);

ALTER TABLE ONLY public.agenda_blocks
    ADD CONSTRAINT agenda_blocks_member_operation_id_fk FOREIGN KEY (org_id, member_operation_id) REFERENCES public.member_operations(org_id, id) ON DELETE SET NULL (member_operation_id);

ALTER TABLE ONLY public.agenda_blocks
    ADD CONSTRAINT agenda_blocks_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id);

ALTER TABLE ONLY public.agenda_blocks
    ADD CONSTRAINT agenda_blocks_unit_id_fk FOREIGN KEY (org_id, unit_id) REFERENCES public.units(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_customer_id_fk FOREIGN KEY (org_id, customer_id) REFERENCES public.customers(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_member_id_fk FOREIGN KEY (org_id, member_id) REFERENCES public.memberships(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_member_operation_id_fk FOREIGN KEY (org_id, member_operation_id) REFERENCES public.member_operations(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_service_id_fk FOREIGN KEY (org_id, service_id) REFERENCES public.catalog_items(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.appointments
    ADD CONSTRAINT appointments_unit_id_fk FOREIGN KEY (org_id, unit_id) REFERENCES public.units(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.cash_movements
    ADD CONSTRAINT cash_movements_order_id_fk FOREIGN KEY (org_id, order_id) REFERENCES public.orders(org_id, id) ON DELETE SET NULL (order_id) DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY public.cash_movements
    ADD CONSTRAINT cash_movements_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.cash_movements
    ADD CONSTRAINT cash_movements_unit_id_fk FOREIGN KEY (org_id, unit_id) REFERENCES public.units(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.catalog_item_units
    ADD CONSTRAINT catalog_item_units_catalog_item_id_fk FOREIGN KEY (org_id, catalog_item_id) REFERENCES public.catalog_items(org_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.catalog_item_units
    ADD CONSTRAINT catalog_item_units_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.catalog_item_units
    ADD CONSTRAINT catalog_item_units_unit_id_fk FOREIGN KEY (org_id, unit_id) REFERENCES public.units(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.catalog_items
    ADD CONSTRAINT catalog_items_category_id_fk FOREIGN KEY (org_id, category_id) REFERENCES public.categories(org_id, id) ON DELETE SET NULL (category_id);

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id);

ALTER TABLE ONLY public.charges
    ADD CONSTRAINT charges_customer_id_fk FOREIGN KEY (org_id, customer_id) REFERENCES public.customers(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.charges
    ADD CONSTRAINT charges_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.charges
    ADD CONSTRAINT charges_subscription_id_fk FOREIGN KEY (org_id, subscription_id) REFERENCES public.subscriptions(org_id, id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY public.charges
    ADD CONSTRAINT charges_unit_id_fk FOREIGN KEY (org_id, unit_id) REFERENCES public.units(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.commissions
    ADD CONSTRAINT commissions_order_id_fk FOREIGN KEY (org_id, order_id) REFERENCES public.orders(org_id, id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY public.commissions
    ADD CONSTRAINT commissions_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.customers
    ADD CONSTRAINT customers_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id);

ALTER TABLE ONLY public.fixed_cost_overrides
    ADD CONSTRAINT fixed_cost_overrides_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id);

ALTER TABLE ONLY public.fixed_cost_overrides
    ADD CONSTRAINT fixed_cost_overrides_unit_id_fk FOREIGN KEY (org_id, unit_id) REFERENCES public.units(org_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.fixed_costs
    ADD CONSTRAINT fixed_costs_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id);

ALTER TABLE ONLY public.fixed_costs
    ADD CONSTRAINT fixed_costs_unit_id_fk FOREIGN KEY (org_id, unit_id) REFERENCES public.units(org_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.goals
    ADD CONSTRAINT goals_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id);

ALTER TABLE ONLY public.goals
    ADD CONSTRAINT goals_unit_id_fk FOREIGN KEY (org_id, unit_id) REFERENCES public.units(org_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.invites
    ADD CONSTRAINT invites_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id);

ALTER TABLE ONLY public.member_operation_services
    ADD CONSTRAINT member_operation_services_member_operation_id_fk FOREIGN KEY (org_id, member_operation_id) REFERENCES public.member_operations(org_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.member_operation_services
    ADD CONSTRAINT member_operation_services_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.member_operation_services
    ADD CONSTRAINT member_operation_services_service_id_fk FOREIGN KEY (org_id, service_id) REFERENCES public.catalog_items(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.member_operation_units
    ADD CONSTRAINT member_operation_units_member_operation_id_fk FOREIGN KEY (org_id, member_operation_id) REFERENCES public.member_operations(org_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.member_operation_units
    ADD CONSTRAINT member_operation_units_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.member_operation_units
    ADD CONSTRAINT member_operation_units_unit_id_fk FOREIGN KEY (org_id, unit_id) REFERENCES public.units(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.member_operations
    ADD CONSTRAINT member_operations_member_id_fk FOREIGN KEY (org_id, member_id) REFERENCES public.memberships(org_id, id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE ONLY public.member_operations
    ADD CONSTRAINT member_operations_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id);

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_rls_unit_scope_fk FOREIGN KEY (org_id, rls_unit_scope) REFERENCES public.units(org_id, id) ON DELETE SET NULL (rls_unit_scope);

ALTER TABLE ONLY public.message_templates
    ADD CONSTRAINT message_templates_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id);

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id);

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_appointment_id_fk FOREIGN KEY (org_id, appointment_id) REFERENCES public.appointments(org_id, id) ON DELETE SET NULL (appointment_id);

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_customer_id_fk FOREIGN KEY (org_id, customer_id) REFERENCES public.customers(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_unit_id_fk FOREIGN KEY (org_id, unit_id) REFERENCES public.units(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.org_billing
    ADD CONSTRAINT org_billing_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.plan_included_categories
    ADD CONSTRAINT plan_included_categories_category_id_fk FOREIGN KEY (org_id, category_id) REFERENCES public.categories(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.plan_included_categories
    ADD CONSTRAINT plan_included_categories_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.plan_included_categories
    ADD CONSTRAINT plan_included_categories_plan_id_fk FOREIGN KEY (org_id, plan_id) REFERENCES public.subscription_plans(org_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.plan_included_items
    ADD CONSTRAINT plan_included_items_item_id_fk FOREIGN KEY (org_id, item_id) REFERENCES public.catalog_items(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.plan_included_items
    ADD CONSTRAINT plan_included_items_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.plan_included_items
    ADD CONSTRAINT plan_included_items_plan_id_fk FOREIGN KEY (org_id, plan_id) REFERENCES public.subscription_plans(org_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.plan_unit_allowlist
    ADD CONSTRAINT plan_unit_allowlist_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.plan_unit_allowlist
    ADD CONSTRAINT plan_unit_allowlist_plan_id_fk FOREIGN KEY (org_id, plan_id) REFERENCES public.subscription_plans(org_id, id) ON DELETE CASCADE;

ALTER TABLE ONLY public.plan_unit_allowlist
    ADD CONSTRAINT plan_unit_allowlist_unit_id_fk FOREIGN KEY (org_id, unit_id) REFERENCES public.units(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.subscription_plans
    ADD CONSTRAINT subscription_plans_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id);

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_customer_id_fk FOREIGN KEY (org_id, customer_id) REFERENCES public.customers(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE;

ALTER TABLE ONLY public.subscriptions
    ADD CONSTRAINT subscriptions_unit_id_fk FOREIGN KEY (org_id, unit_id) REFERENCES public.units(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY public.units
    ADD CONSTRAINT units_org_id_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id);

ALTER TABLE public.agenda_blocks ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.appointments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.cash_movements ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.catalog_item_units ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.catalog_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.charges ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.client_funnel_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.commissions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fixed_cost_overrides ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.fixed_costs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.member_funnel_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.member_operation_services ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.member_operation_units ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.member_operations ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.memberships ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.message_templates ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.org_billing ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.org_billing_stripe_index ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.org_links ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.orgs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.plan_included_categories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.plan_included_items ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.plan_unit_allowlist ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.product ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.stripe_webhook_events ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.units ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

