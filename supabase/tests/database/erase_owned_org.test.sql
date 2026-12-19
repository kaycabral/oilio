-- Erasing the business of an owner who is its only member
-- (20261220120300_erase_owned_org.sql): every org row goes, in every table with
-- an org_id (so a new table cannot be forgotten), except production NFC-e kept
-- for the fiscal retention, which stay unlinked from people under a tombstone.
BEGIN;
SELECT plan(25);

CREATE FUNCTION pg_temp.act_as(uid text) RETURNS void LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000000',
    'role', 'authenticated', 'app_metadata', json_build_object('oilio_uid', uid))::text, true);
$$;

CREATE FUNCTION pg_temp.org_rows(p_org_id text) RETURNS TABLE (table_name text, row_count bigint)
LANGUAGE plpgsql AS $$
DECLARE t record;
BEGIN
  FOR t IN SELECT c.table_schema, c.table_name FROM information_schema.columns c
           JOIN information_schema.tables tb USING (table_schema, table_name)
           WHERE c.column_name = 'org_id' AND c.table_schema IN ('public', 'private')
             AND tb.table_type = 'BASE TABLE' LOOP
    table_name := t.table_schema || '.' || t.table_name;
    EXECUTE format('SELECT count(*) FROM %I.%I WHERE org_id = $1', t.table_schema, t.table_name)
      INTO row_count USING p_org_id;
    IF row_count > 0 THEN RETURN NEXT; END IF;
  END LOOP;
END
$$;

CREATE FUNCTION pg_temp.business(p_org text, p_owner text, p_client text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  v_unit text := p_org || '-u';
  v_cert uuid := vault.create_secret('pfx', p_org || '-cert');
  v_pass uuid := vault.create_secret('pass', p_org || '-pass');
BEGIN
  INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at) VALUES
    (p_owner, p_owner || '@t', 'Owner', true, true, now(), now()),
    (p_client, p_client || '@t', 'Client', true, true, now(), now());
  INSERT INTO public.orgs (org_id, id, name, slug, vertical, owner_user_id, branding, created_at, updated_at)
    VALUES (p_org, p_org, 'Biz ' || p_org, p_org, 'barbershop', p_owner, '{"logo":"x"}', now(), now());
  INSERT INTO public.memberships (org_id, id, user_id, role, status, joined_at, permissions, updated_at)
    VALUES (p_org, p_org || '_' || p_owner, p_owner, 'owner', 'active', now(), private.default_permissions('owner'), now());
  INSERT INTO public.units (org_id, id, name, slug, timezone, agenda_mode, fiscal_kind, address, agenda, fiscal, public_visible, created_at, updated_at)
    VALUES (p_org, v_unit, 'Unit', v_unit, 'America/Sao_Paulo', 'appointment', 'informal',
      '{"postalCode":"1","state":"SP","city":"SP","neighborhood":"C","street":"R"}', '{}', '{}', true, now(), now());
  INSERT INTO public.unit_billing_holds (org_id, unit_id) VALUES (p_org, v_unit);
  INSERT INTO public.unit_nfce_settings (org_id, unit_id, certificate_secret_id, certificate_password_secret_id)
    VALUES (p_org, v_unit, v_cert, v_pass);
  INSERT INTO public.customers (org_id, id, user_id, created_at, updated_at) VALUES (p_org, 'cust', p_client, now(), now());
  INSERT INTO public.org_links (user_id, org_id, linked_at) VALUES (p_client, p_org, now());
  UPDATE public.users SET current_org_id = p_org WHERE uid IN (p_owner, p_client);
  INSERT INTO public.categories (org_id, id, name, active, created_at, updated_at) VALUES (p_org, 'cat', 'Cortes', true, now(), now());
  INSERT INTO public.catalog_items (org_id, id, kind, name, category_id, price_cents, price_visibility, active,
    duration_minutes, unit_id, public_visible, created_at, updated_at)
    VALUES (p_org, 'svc', 'service', 'Corte', 'cat', 5000, 'visible', true, 30, v_unit, true, now(), now());
  INSERT INTO public.member_operations (org_id, id, user_id, member_id, unit_ids, catalog_service_ids, created_at, updated_at)
    VALUES (p_org, 'mo', p_owner, p_org || '_' || p_owner, jsonb_build_array(v_unit), '["svc"]', now(), now());
  INSERT INTO public.subscription_plans (org_id, id, unit_id, name, price_cents, billing_cycle, active, usage_limit_kind,
    usage_limit, included_item_ids, included_category_ids, created_at, updated_at)
    VALUES (p_org, 'plan', v_unit, 'Mensal', 9000, 'monthly', true, 'unlimited', '{}', '["svc"]', '["cat"]', now(), now());
  INSERT INTO public.subscriptions (org_id, id, unit_id, customer_id, status, billing_cycle, cancel_at_period_end,
    past_due_cycles, past_due_threshold, plan, current_period, created_at, updated_at)
    VALUES (p_org, 'sub', v_unit, 'cust', 'active', 'monthly', false, 0, 3, '{}', '{}', now(), now());
  INSERT INTO public.charges (org_id, id, unit_id, subscription_id, customer_id, amount_cents, period_start_at,
    period_end_at, due_date, status, attempts, created_at, updated_at)
    VALUES (p_org, 'chg', v_unit, 'sub', 'cust', 9000, now(), now(), now(), 'scheduled', 0, now(), now());
  INSERT INTO public.appointments (org_id, id, unit_id, member_id, member_operation_id, customer_id, service_id,
    customer_user_id, start_at, end_at, status, service_price_cents_snapshot, service_duration_minutes_snapshot, created_at, updated_at)
    VALUES (p_org, 'appt', v_unit, p_org || '_' || p_owner, 'mo', 'cust', 'svc', p_client,
      '2030-01-07 13:00+00', '2030-01-07 13:30+00', 'completed', 5000, 30, now(), now());
  INSERT INTO public.orders (org_id, id, unit_id, customer_id, appointment_id, status, closed_at, payment_method,
    discount_cents, subtotal_cents, total_cents, items, created_at, updated_at) VALUES
    (p_org, 'ord-prod', v_unit, 'cust', 'appt', 'closed', now(), 'pix', 0, 5000, 5000,
      '[{"id":"i1","kind":"service","refId":"svc","name":"Corte","quantity":1,"unitPriceCents":5000}]', now(), now()),
    (p_org, 'ord-test', v_unit, 'cust', NULL, 'closed', now(), 'cash', 0, 5000, 5000, '[]', now(), now());
  INSERT INTO public.commissions (org_id, id, order_id, order_item_id, attributed_user_id, attributed_member_name,
    item_kind, item_name, item_total_cents, commission_kind, commission_value, amount_cents, liquidation_status, created_at)
    VALUES (p_org, 'com', 'ord-prod', 'i1', p_owner, 'Owner', 'service', 'Corte', 5000, 'percentage', 40, 2000, 'pendente', now());
  INSERT INTO public.cash_movements (org_id, id, unit_id, kind, direction, amount_cents, order_id, recorded_by_uid, created_at)
    VALUES (p_org, 'cash', v_unit, 'sale', 'in', 5000, 'ord-prod', p_owner, now());
  INSERT INTO public.fiscal_documents (org_id, unit_id, order_id, environment, series, number, status, created_by)
    VALUES (p_org, v_unit, 'ord-test', 'homologation', 1, 1, 'pending', p_owner);
  PERFORM public.record_lead_qr_scan(p_org, NULL, NULL, NULL, NULL, 'mobile');
  INSERT INTO public.unit_nfse_settings (org_id, unit_id) VALUES (p_org, v_unit);
  INSERT INTO public.unit_nfe_settings (org_id, unit_id) VALUES (p_org, v_unit);
  INSERT INTO public.fiscal_recipients (org_id, id, tax_id, name) VALUES (p_org, p_org || '-rcp', '11222333000181', 'Buyer');
  INSERT INTO public.nfe_documents (org_id, unit_id, order_id, recipient_id, recipient, environment, series, number, status, created_by)
    VALUES (p_org, v_unit, 'ord-test', p_org || '-rcp', '{}', 'homologation', 1, 1, 'pending', p_owner);
  INSERT INTO public.nfse_documents (org_id, unit_id, order_id, environment, series, number, status, created_by)
    VALUES (p_org, v_unit, 'ord-test', 'homologation', 1, 1, 'pending', p_owner);
END
$$;

SELECT pg_temp.business('biz-a', 'owner-a', 'client-a');
SELECT pg_temp.business('biz-b', 'owner-b', 'client-b');
INSERT INTO public.fiscal_documents (org_id, unit_id, order_id, environment, series, number, status, access_key, protocol, xml, buyer_tax_id, created_by)
  VALUES ('biz-b', 'biz-b-u', 'ord-prod', 'production', 1, 7, 'authorized', repeat('1', 44), 'p1', '<nfe/>', '12345678909', 'owner-b');
INSERT INTO public.nfse_documents (org_id, id, unit_id, order_id, environment, series, number, status, access_key, xml, issued_at, cancelled_at, customer_tax_id, created_by)
  VALUES ('biz-b', 'nfse-old', 'biz-b-u', 'ord-prod', 'production', 1, 3, 'replaced', repeat('2', 50), '<nfse/>', now(), NULL, '12345678909', 'owner-b');
INSERT INTO public.nfse_documents (org_id, id, unit_id, order_id, environment, series, number, status, access_key, xml, issued_at, replaces_id, customer_tax_id, created_by)
  VALUES ('biz-b', 'nfse-new', 'biz-b-u', 'ord-prod', 'production', 1, 4, 'issued', repeat('3', 50), '<nfse/>', now(), 'nfse-old', '12345678909', 'owner-b');
INSERT INTO public.fiscal_recipients (org_id, id, tax_id, name, email) VALUES ('biz-b', 'rcp-prod', '44555666000172', 'Buyer Ltda', 'b@b');
INSERT INTO public.nfe_documents (org_id, id, unit_id, order_id, recipient_id, recipient, environment, series, number, status, access_key, protocol, xml, authorized_at, created_by)
  VALUES ('biz-b', 'nfe-prod', 'biz-b-u', 'ord-prod', 'rcp-prod', '{"name":"Buyer Ltda"}', 'production', 1, 9, 'authorized', repeat('4', 44), 'p9', '<nfe/>', now(), 'owner-b');
INSERT INTO public.nfe_events (org_id, document_id, unit_id, sequence, correction, protocol, xml, created_by)
  VALUES ('biz-b', 'nfe-prod', 'biz-b-u', 1, 'Corrige o endereço de entrega', 'pe1', '<evt/>', 'owner-b');
SELECT pg_temp.business('biz-c', 'owner-c', 'client-c');
INSERT INTO public.users (uid, email, display_name, email_verified, completion_completed, created_at, updated_at)
  VALUES ('desk-c', 'd@t', 'Desk', true, true, now(), now());
INSERT INTO public.memberships (org_id, id, user_id, role, status, joined_at, permissions, updated_at)
  VALUES ('biz-c', 'biz-c_desk-c', 'desk-c', 'receptionist', 'active', now(), private.default_permissions('receptionist'), now());

SET LOCAL ROLE authenticated;

SELECT pg_temp.act_as('client-a');
SELECT throws_ok($$ SELECT public.erase_owned_org('biz-a') $$, '42501', NULL, 'only the owner erases the business');
SELECT pg_temp.act_as('owner-c');
SELECT throws_ok($$ SELECT public.erase_owned_org('biz-c') $$, 'P0001', 'org_has_members',
  'a business with other active members is not erased');

SELECT pg_temp.act_as('owner-a');
SELECT is(public.erase_owned_org('biz-a'), '{"keptFiscalDocuments":0}'::jsonb, 'the sole owner erases the business');

RESET ROLE;
SELECT is_empty($$ SELECT * FROM pg_temp.org_rows('biz-a') $$, 'no row of the business is left in any table');
SELECT is((SELECT count(*)::int FROM vault.secrets WHERE name IN ('biz-a-cert', 'biz-a-pass')), 0,
  'the certificate secrets are deleted');
SELECT is((SELECT current_org_id FROM public.users WHERE uid = 'client-a'), NULL, 'nobody points to the business anymore');
SELECT is((SELECT count(*)::int FROM public.users WHERE uid IN ('owner-a', 'client-a')), 2,
  'people keep their own accounts (the owner is anonymized by the account deletion)');
SELECT isnt_empty($$ SELECT * FROM pg_temp.org_rows('biz-c') $$, 'a refused erase changes nothing');
SELECT isnt_empty($$ SELECT 1 FROM public.subscriptions WHERE org_id = 'biz-b' $$, 'other businesses are untouched');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('owner-b');
SELECT is(public.erase_owned_org('biz-b'), '{"keptFiscalDocuments":4}'::jsonb,
  'a business with production invoices is erased except the fiscal record');

RESET ROLE;
SELECT set_eq($$ SELECT table_name FROM pg_temp.org_rows('biz-b') $$,
  ARRAY['public.orgs', 'public.units', 'public.orders', 'public.fiscal_documents', 'public.nfse_documents',
    'public.nfe_documents', 'public.nfe_events', 'public.fiscal_recipients'],
  'only the tombstone, the unit, the order and the invoices remain');
SELECT set_eq($$ SELECT id FROM public.nfse_documents WHERE org_id = 'biz-b' $$, ARRAY['nfse-old', 'nfse-new'],
  'the production NFS-e chain stays, the test one goes');
SELECT set_eq($$ SELECT id FROM public.nfe_documents WHERE org_id = 'biz-b' $$, ARRAY['nfe-prod'],
  'the production NF-e and its correction letter stay, the test one goes');
SELECT is((SELECT row(tax_id, name, email, anonymized_at IS NOT NULL)::text FROM public.fiscal_recipients WHERE org_id = 'biz-b'),
  '(,,,t)', 'the NF-e recipient kept for the invoice is anonymized');
SELECT is((SELECT count(*)::int FROM public.nfe_documents WHERE org_id = 'biz-b' AND created_by IS NOT NULL)
  + (SELECT count(*)::int FROM public.nfe_events WHERE org_id = 'biz-b' AND created_by IS NOT NULL), 0,
  'the NF-e and their letters no longer name their author');
SELECT is((SELECT count(*)::int FROM public.nfse_documents WHERE org_id = 'biz-b' AND created_by IS NOT NULL), 0,
  'the NFS-e no longer name their author');
SELECT is((SELECT count(*)::int FROM public.fiscal_documents WHERE org_id = 'biz-b'), 1, 'only the production NFC-e stays');
SELECT is((SELECT created_by FROM public.fiscal_documents WHERE org_id = 'biz-b'), NULL, 'the NFC-e no longer names its author');
SELECT is((SELECT buyer_tax_id FROM public.fiscal_documents WHERE org_id = 'biz-b'), '12345678909',
  'the NFC-e keeps its legal content');
SELECT is((SELECT customer_id FROM public.orders WHERE org_id = 'biz-b'), NULL, 'the kept order is unlinked from the customer');
SELECT is((SELECT appointment_id FROM public.orders WHERE org_id = 'biz-b'), NULL, 'the kept order is unlinked from the agenda');
SELECT ok((SELECT erased_at IS NOT NULL AND branding = '{}' FROM public.orgs WHERE org_id = 'biz-b'), 'the org is a tombstone');
SELECT ok((SELECT NOT public_visible AND archived_at IS NOT NULL FROM public.units WHERE org_id = 'biz-b'),
  'the kept unit is archived and hidden');

SET LOCAL ROLE anon;
SELECT is_empty($$ SELECT 1 FROM public.orgs WHERE org_id = 'biz-b' $$, 'the public cannot see an erased business');
SELECT isnt_empty($$ SELECT 1 FROM public.orgs WHERE org_id = 'biz-c' $$, 'the public still sees a live business');

SELECT * FROM finish();
ROLLBACK;
