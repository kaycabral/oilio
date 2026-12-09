-- Erasing a business whose only member deletes their account (#113, LGPD).
-- Everything the org holds is deleted in one transaction, except what the law
-- requires to keep: invoices issued in production (NFC-e authorized or
-- cancelled, their numbering voids, NFS-e issued, cancelled or replaced) stay
-- for the fiscal retention period, with the order and the unit they point to.
-- What stays is stripped of links to people (customer, appointment, author)
-- and the org becomes a tombstone: `erased_at` set, hidden from every reader.
-- Stripe subscriptions are cancelled by the app before this runs.

ALTER TABLE public.orgs ADD COLUMN erased_at timestamptz;

ALTER POLICY "orgs: public profile" ON public.orgs USING (erased_at IS NULL);

CREATE FUNCTION public.erase_owned_org(p_org_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid text := private.current_uid();
  v_kept_nfce text[];
  v_kept_nfse text[];
  v_kept_orders text[];
  v_kept_units text[];
BEGIN
  IF NOT private.is_owner(p_org_id) THEN
    RAISE EXCEPTION 'owner required' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.memberships
             WHERE org_id = p_org_id AND user_id <> v_uid AND status = 'active') THEN
    RAISE EXCEPTION 'org_has_members' USING ERRCODE = 'P0001';
  END IF;

  SELECT coalesce(array_agg(id), '{}') INTO v_kept_nfce FROM public.fiscal_documents
    WHERE org_id = p_org_id AND environment = 'production' AND status IN ('authorized', 'cancelled');
  SELECT coalesce(array_agg(id), '{}') INTO v_kept_nfse FROM public.nfse_documents
    WHERE org_id = p_org_id AND environment = 'production' AND status IN ('issued', 'cancelled', 'replaced');
  SELECT coalesce(array_agg(DISTINCT order_id), '{}') INTO v_kept_orders FROM (
    SELECT order_id FROM public.fiscal_documents WHERE org_id = p_org_id AND id = ANY (v_kept_nfce)
    UNION SELECT order_id FROM public.nfse_documents WHERE org_id = p_org_id AND id = ANY (v_kept_nfse)) kept;
  SELECT coalesce(array_agg(DISTINCT unit_id), '{}') INTO v_kept_units FROM (
    SELECT unit_id FROM public.fiscal_documents WHERE org_id = p_org_id AND id = ANY (v_kept_nfce)
    UNION SELECT unit_id FROM public.nfse_documents WHERE org_id = p_org_id AND id = ANY (v_kept_nfse)
    UNION SELECT unit_id FROM public.fiscal_number_voids
      WHERE org_id = p_org_id AND environment = 'production') kept;

  DELETE FROM public.fiscal_documents WHERE org_id = p_org_id AND id <> ALL (v_kept_nfce);
  DELETE FROM public.fiscal_number_voids WHERE org_id = p_org_id AND environment <> 'production';
  UPDATE public.nfse_documents SET replaces_id = NULL
    WHERE org_id = p_org_id AND id <> ALL (v_kept_nfse);
  DELETE FROM public.nfse_documents WHERE org_id = p_org_id AND id <> ALL (v_kept_nfse);
  UPDATE public.fiscal_documents SET created_by = NULL WHERE org_id = p_org_id;
  UPDATE public.fiscal_number_voids SET created_by = NULL WHERE org_id = p_org_id;
  UPDATE public.nfse_documents SET created_by = NULL WHERE org_id = p_org_id;

  DELETE FROM public.commissions WHERE org_id = p_org_id;
  DELETE FROM public.cash_movements WHERE org_id = p_org_id;
  DELETE FROM public.charges WHERE org_id = p_org_id;
  UPDATE public.orders SET customer_id = NULL, appointment_id = NULL
    WHERE org_id = p_org_id AND id = ANY (v_kept_orders);
  DELETE FROM public.orders WHERE org_id = p_org_id AND id <> ALL (v_kept_orders);
  DELETE FROM public.subscriptions WHERE org_id = p_org_id;
  DELETE FROM public.appointments WHERE org_id = p_org_id;
  DELETE FROM public.agenda_blocks WHERE org_id = p_org_id;

  DELETE FROM public.subscription_plans WHERE org_id = p_org_id;
  DELETE FROM public.member_operations WHERE org_id = p_org_id;
  DELETE FROM public.catalog_items WHERE org_id = p_org_id;
  DELETE FROM public.categories WHERE org_id = p_org_id;
  DELETE FROM public.customers WHERE org_id = p_org_id;
  DELETE FROM public.invites WHERE org_id = p_org_id;
  DELETE FROM public.notifications WHERE org_id = p_org_id;
  DELETE FROM public.message_templates WHERE org_id = p_org_id;
  DELETE FROM public.goals WHERE org_id = p_org_id;
  DELETE FROM public.fixed_cost_overrides WHERE org_id = p_org_id;
  DELETE FROM public.fixed_costs WHERE org_id = p_org_id;
  DELETE FROM public.data_imports WHERE org_id = p_org_id;
  DELETE FROM public.client_funnel_events WHERE org_id = p_org_id;
  DELETE FROM public.member_funnel_events WHERE org_id = p_org_id;
  DELETE FROM public.memberships WHERE org_id = p_org_id;
  DELETE FROM public.org_roles WHERE org_id = p_org_id;
  DELETE FROM public.org_links WHERE org_id = p_org_id;
  DELETE FROM public.org_billing WHERE org_id = p_org_id;
  DELETE FROM private.order_number_counters WHERE org_id = p_org_id;

  DELETE FROM vault.secrets WHERE id IN (
    SELECT s.certificate_secret_id FROM public.unit_nfce_settings s WHERE s.org_id = p_org_id
    UNION SELECT s.certificate_password_secret_id FROM public.unit_nfce_settings s WHERE s.org_id = p_org_id
    UNION SELECT s.csc_secret_id FROM public.unit_nfce_settings s WHERE s.org_id = p_org_id);
  DELETE FROM public.unit_nfce_settings WHERE org_id = p_org_id;
  DELETE FROM public.unit_nfse_settings WHERE org_id = p_org_id;
  DELETE FROM public.self_booking_blocked WHERE org_id = p_org_id;
  DELETE FROM public.unit_billing_holds WHERE org_id = p_org_id;
  DELETE FROM public.unit_billing WHERE org_id = p_org_id;
  DELETE FROM public.units WHERE org_id = p_org_id AND id <> ALL (v_kept_units);
  UPDATE public.units SET public_visible = false, archived_at = coalesce(archived_at, now()), updated_at = now()
    WHERE org_id = p_org_id;

  UPDATE public.users SET current_org_id = NULL WHERE current_org_id = p_org_id;

  IF cardinality(v_kept_units) = 0 THEN
    DELETE FROM public.orgs WHERE org_id = p_org_id;
  ELSE
    UPDATE public.orgs SET erased_at = now(), branding = '{}', website = NULL, updated_at = now()
      WHERE org_id = p_org_id;
  END IF;

  RETURN jsonb_build_object('keptFiscalDocuments', cardinality(v_kept_nfce) + cardinality(v_kept_nfse));
END
$$;

REVOKE ALL ON FUNCTION public.erase_owned_org(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erase_owned_org(text) TO authenticated;
