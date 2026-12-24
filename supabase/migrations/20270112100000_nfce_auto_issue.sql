-- Automatic NFC-e at checkout (#490): a unit that issues a note on every sale
-- turns auto_issue on and the checkout issues the NFC-e as soon as the sale
-- closes, with no choice left to the operator. Off by default: the issue
-- button stays. A failed issue never undoes the sale; the note follows the
-- regular contingency and retry flow.

ALTER TABLE public.unit_nfce_settings
  ADD COLUMN auto_issue boolean NOT NULL DEFAULT false;

GRANT SELECT (auto_issue) ON public.unit_nfce_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.unit_nfce_settings TO service_role;

DROP FUNCTION public.save_unit_nfce_retail(text, text, bigint, smallint, text, boolean);

CREATE FUNCTION public.save_unit_nfce_retail(p_org_id text, p_unit_id text,
  p_buyer_id_threshold_cents bigint, p_scale_code_length smallint, p_scale_value text,
  p_offline_contingency boolean, p_auto_issue boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_settings public.unit_nfce_settings;
BEGIN
  IF NOT private.can(p_org_id, 'canManageOperators')
    OR NOT private.can_access_unit(p_org_id, p_unit_id) THEN
    RAISE EXCEPTION 'not_allowed' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_settings FROM public.unit_nfce_settings
  WHERE org_id = p_org_id AND unit_id = p_unit_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'nfce_not_configured' USING ERRCODE = 'P0001';
  END IF;
  IF p_offline_contingency AND v_settings.csc_id IS NULL THEN
    RAISE EXCEPTION 'csc_required' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.unit_nfce_settings SET
    buyer_id_threshold_cents = p_buyer_id_threshold_cents,
    scale_code_length = p_scale_code_length,
    scale_value = p_scale_value,
    offline_contingency = p_offline_contingency,
    auto_issue = p_auto_issue,
    updated_at = now()
  WHERE org_id = p_org_id AND unit_id = p_unit_id;
END;
$$;

REVOKE ALL ON FUNCTION public.save_unit_nfce_retail(text, text, bigint, smallint, text, boolean,
  boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_unit_nfce_retail(text, text, bigint, smallint, text, boolean,
  boolean) TO authenticated;
