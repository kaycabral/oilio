-- Cancelar venda em um passo: cancel_closed_order estorna a venda fechada
-- (estoque, caixa, comissão, cota) e a marca cancelada numa transação só. A
-- nota viva continua bloqueando (o app cancela a NFC-e antes). Quem pode
-- cancelar a venda também pode cancelar a NFC-e dela.

CREATE OR REPLACE FUNCTION public.nfce_begin_cancel(p_org_id text, p_document_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_document public.fiscal_documents;
BEGIN
  IF NOT (private.can(p_org_id, 'canCharge') OR private.can_void_sales(p_org_id)) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_document FROM public.fiscal_documents
  WHERE org_id = p_org_id AND id = p_document_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.can_access_unit(p_org_id, v_document.unit_id) THEN
    RAISE EXCEPTION 'unit_out_of_scope' USING ERRCODE = '42501';
  END IF;
  IF v_document.status <> 'authorized' THEN
    RAISE EXCEPTION 'document_not_authorized' USING ERRCODE = 'P0001';
  END IF;
  IF v_document.cancel_started_at > now() - interval '90 seconds' THEN
    RAISE EXCEPTION 'cancel_in_progress' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.fiscal_documents SET cancel_started_at = now()
  WHERE org_id = p_org_id AND id = p_document_id;
  RETURN jsonb_build_object('documentId', v_document.id, 'unitId', v_document.unit_id,
    'environment', v_document.environment, 'accessKey', v_document.access_key,
    'protocol', v_document.protocol,
    'state', (SELECT u.address ->> 'state' FROM public.units u
      WHERE u.org_id = p_org_id AND u.id = v_document.unit_id));
END;
$$;

CREATE FUNCTION public.cancel_closed_order(p_org_id text, p_order_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_member public.memberships;
BEGIN
  v_member := private.membership(p_org_id);
  IF v_member.org_id IS NULL OR NOT private.can_void_sales(p_org_id) THEN
    RAISE EXCEPTION 'not_a_manager' USING ERRCODE = '42501';
  END IF;
  PERFORM private.undo_closed_order(p_org_id, p_order_id, NULL);
  UPDATE public.orders SET status = 'cancelled', updated_at = now()
  WHERE org_id = p_org_id AND id = p_order_id AND status = 'open';
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_closed_order(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_closed_order(text, text) TO authenticated, service_role;
