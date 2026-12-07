-- Customer import from another system (first source: Cash Barber), done with
-- the owner's own account there. A background job (20261215110000) reads the
-- source, plans each customer (create, fill the blanks of an existing one, or
-- only link one that manages their own profile) and stores the plan as a
-- preview. The owner confirms and apply_customer_import runs the plan in one
-- transaction.
-- An import never overwrites what the org already has: it only fills empty
-- fields, and never touches the profile of a customer with their own account.
-- import_links remembers where each customer came from, so importing again
-- completes instead of duplicating.

ALTER TABLE public.users ADD COLUMN address jsonb;
ALTER TABLE public.users ADD CONSTRAINT users_address_shape CHECK (
  address IS NULL OR jsonb_typeof(address) = 'object');
ALTER TABLE public.users DROP CONSTRAINT users_anonymized_pii_scrubbed;
ALTER TABLE public.users ADD CONSTRAINT users_anonymized_pii_scrubbed CHECK (
  anonymized_at IS NULL OR (mobile IS NULL AND birth_date IS NULL AND address IS NULL));

CREATE TABLE public.data_imports (
  org_id text NOT NULL,
  id text NOT NULL,
  source text NOT NULL,
  entity text NOT NULL,
  status text NOT NULL,
  plan jsonb,
  summary jsonb NOT NULL,
  home_unit_id text,
  created_by text NOT NULL,
  details_total integer,
  details_done integer NOT NULL DEFAULT 0,
  failure text,
  token_secret_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  applied_at timestamptz,
  PRIMARY KEY (org_id, id),
  CONSTRAINT data_imports_org_fk FOREIGN KEY (org_id) REFERENCES public.orgs(org_id) ON DELETE CASCADE,
  CONSTRAINT data_imports_source_check CHECK (source = 'cashbarber'),
  CONSTRAINT data_imports_entity_check CHECK (entity = 'customers'),
  CONSTRAINT data_imports_status_check CHECK (
    status = ANY (ARRAY['reading', 'preview', 'applied', 'discarded', 'failed'])),
  CONSTRAINT data_imports_plan_while_open CHECK (
    (status = 'preview' AND plan IS NOT NULL AND jsonb_typeof(plan) = 'array')
    OR (status = 'reading' AND (plan IS NULL OR jsonb_typeof(plan) = 'array'))
    OR (status NOT IN ('preview', 'reading') AND plan IS NULL)),
  CONSTRAINT data_imports_token_only_while_reading CHECK (status = 'reading' OR token_secret_id IS NULL),
  CONSTRAINT data_imports_failure CHECK (
    (status = 'failed') = (failure IS NOT NULL)
    AND (failure IS NULL OR failure = ANY (ARRAY['session_expired', 'unavailable', 'expired']))),
  CONSTRAINT data_imports_details_progress CHECK (
    details_done >= 0 AND (details_total IS NULL OR details_done <= details_total)),
  CONSTRAINT data_imports_applied_at CHECK ((status = 'applied') = (applied_at IS NOT NULL))
);

CREATE TABLE public.import_links (
  org_id text NOT NULL,
  source text NOT NULL,
  entity text NOT NULL,
  external_id text NOT NULL,
  local_id text NOT NULL,
  import_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, source, entity, external_id),
  CONSTRAINT import_links_import_fk FOREIGN KEY (org_id, import_id)
    REFERENCES public.data_imports(org_id, id) ON DELETE CASCADE,
  CONSTRAINT import_links_external_id_nonempty CHECK (char_length(btrim(external_id)) > 0)
);
CREATE INDEX import_links_local_idx ON public.import_links (org_id, entity, local_id);
CREATE UNIQUE INDEX data_imports_one_reading_per_org ON public.data_imports (org_id) WHERE status = 'reading';

ALTER TABLE public.data_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_links ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.data_imports TO authenticated;
GRANT SELECT ON public.import_links TO authenticated;

CREATE POLICY "data_imports: owner reads" ON public.data_imports
  FOR SELECT TO authenticated USING (private.is_owner(org_id));
CREATE POLICY "import_links: owner reads" ON public.import_links
  FOR SELECT TO authenticated USING (private.is_owner(org_id));

-- Discarding drops the plan, and for an import still reading, the source
-- session it holds.
CREATE FUNCTION public.discard_data_import(p_org_id text, p_import_id text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_secret uuid;
BEGIN
  IF NOT private.is_owner(p_org_id) THEN
    RAISE EXCEPTION 'owner required' USING ERRCODE = '42501';
  END IF;
  UPDATE public.data_imports d SET status = 'discarded', plan = NULL, token_secret_id = NULL, updated_at = now()
  FROM (SELECT token_secret_id FROM public.data_imports
        WHERE org_id = p_org_id AND id = p_import_id FOR UPDATE) old
  WHERE d.org_id = p_org_id AND d.id = p_import_id AND d.status IN ('preview', 'reading')
  RETURNING old.token_secret_id INTO v_secret;
  IF v_secret IS NOT NULL THEN
    DELETE FROM vault.secrets WHERE id = v_secret;
  END IF;
END
$$;
REVOKE ALL ON FUNCTION public.discard_data_import(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.discard_data_import(text, text) TO authenticated;

CREATE FUNCTION private.import_target_mobile(org text, mobile text, keep_user text)
RETURNS text
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT CASE WHEN mobile IS NULL OR EXISTS (
    SELECT 1 FROM public.customers c JOIN public.users u ON u.uid = c.user_id
    WHERE c.org_id = org AND c.deactivated_at IS NULL AND u.mobile = mobile
      AND (keep_user IS NULL OR c.user_id <> keep_user)
  ) THEN NULL ELSE mobile END
$$;

CREATE FUNCTION private.org_customer_with_tax_id(org text, tax_id text, except_user text)
RETURNS text
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT c.id FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  WHERE c.org_id = org AND c.deactivated_at IS NULL AND tax_id IS NOT NULL
    AND u.tax_identity->>'kind' = 'individual' AND u.tax_identity->>'taxId' = tax_id
    AND (except_user IS NULL OR c.user_id <> except_user)
  ORDER BY c.created_at LIMIT 1
$$;

CREATE FUNCTION public.apply_customer_import(p_org_id text, p_import_id text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  imp public.data_imports;
  entry jsonb;
  op text;
  ext text;
  target_customer text;
  target_user text;
  target_claimed timestamptz;
  mobile_in text;
  tax_in jsonb;
  created int := 0;
  filled int := 0;
  linked int := 0;
  skipped int := 0;
  over_quota int := 0;
  quota_left integer;
BEGIN
  IF NOT private.is_owner(p_org_id) THEN
    RAISE EXCEPTION 'owner required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO imp FROM public.data_imports
  WHERE org_id = p_org_id AND id = p_import_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'import not found' USING ERRCODE = 'P0002';
  END IF;
  IF imp.status <> 'preview' THEN
    RAISE EXCEPTION 'import already %', imp.status USING ERRCODE = '55000';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('customer-import:' || p_org_id));
  quota_left := private.customer_quota_left(p_org_id);

  FOR entry IN SELECT value FROM jsonb_array_elements(imp.plan) LOOP
    op := entry->>'op';
    ext := entry->>'externalId';
    mobile_in := nullif(btrim(entry->>'mobile'), '');
    tax_in := CASE WHEN nullif(entry->>'taxId', '') IS NULL THEN NULL
      ELSE jsonb_build_object('kind', 'individual', 'taxId', entry->>'taxId') END;
    target_customer := NULL;

    SELECT l.local_id INTO target_customer FROM public.import_links l
    WHERE l.org_id = p_org_id AND l.source = imp.source AND l.entity = 'customers' AND l.external_id = ext;

    IF target_customer IS NULL AND op IN ('fill', 'link') THEN
      target_customer := entry->>'customerId';
    END IF;

    IF target_customer IS NULL THEN
      target_customer := private.org_customer_with_tax_id(p_org_id, nullif(entry->>'taxId', ''), NULL);
    END IF;

    IF target_customer IS NULL AND mobile_in IS NOT NULL THEN
      SELECT c.id INTO target_customer FROM public.customers c JOIN public.users u ON u.uid = c.user_id
      WHERE c.org_id = p_org_id AND c.deactivated_at IS NULL AND u.mobile = mobile_in
      ORDER BY c.created_at LIMIT 1;
    END IF;

    IF target_customer IS NULL AND quota_left IS NOT NULL AND quota_left <= 0 THEN
      over_quota := over_quota + 1;
      CONTINUE;
    END IF;

    IF target_customer IS NULL THEN
      quota_left := quota_left - 1;
      target_user := gen_random_uuid()::text;
      target_customer := gen_random_uuid()::text;
      INSERT INTO public.users (uid, email, display_name, email_verified, mobile, birth_date,
        tax_identity, address, completion_completed, created_at, updated_at)
      VALUES (target_user, nullif(entry->>'email', ''), btrim(entry->>'name'), false, mobile_in,
        nullif(entry->>'birthDate', '')::date, tax_in, nullif(entry->'address', 'null'::jsonb), false, now(), now());
      INSERT INTO public.customers (org_id, id, user_id, home_unit_id, created_at, updated_at)
      VALUES (p_org_id, target_customer, target_user, imp.home_unit_id, now(), now());
      INSERT INTO public.org_links (user_id, org_id, linked_at) VALUES (target_user, p_org_id, now())
      ON CONFLICT DO NOTHING;
      created := created + 1;
    ELSE
      SELECT c.user_id, u.claimed_at INTO target_user, target_claimed
      FROM public.customers c JOIN public.users u ON u.uid = c.user_id
      WHERE c.org_id = p_org_id AND c.id = target_customer AND c.deactivated_at IS NULL;
      IF target_user IS NULL THEN
        skipped := skipped + 1;
        CONTINUE;
      END IF;
      IF target_claimed IS NULL THEN
        UPDATE public.users u SET
          display_name = coalesce(nullif(btrim(u.display_name), ''), btrim(entry->>'name')),
          mobile = coalesce(u.mobile, private.import_target_mobile(p_org_id, mobile_in, target_user)),
          email = coalesce(u.email, nullif(entry->>'email', '')),
          birth_date = coalesce(u.birth_date, nullif(entry->>'birthDate', '')::date),
          tax_identity = coalesce(u.tax_identity, CASE
            WHEN private.org_customer_with_tax_id(p_org_id, tax_in->>'taxId', target_user) IS NULL
            THEN tax_in END),
          address = coalesce(u.address, nullif(entry->'address', 'null'::jsonb)),
          updated_at = now()
        WHERE u.uid = target_user;
        filled := filled + 1;
      ELSE
        linked := linked + 1;
      END IF;
    END IF;

    INSERT INTO public.import_links (org_id, source, entity, external_id, local_id, import_id)
    VALUES (p_org_id, imp.source, 'customers', ext, target_customer, p_import_id)
    ON CONFLICT (org_id, source, entity, external_id) DO NOTHING;
  END LOOP;

  UPDATE public.data_imports SET
    status = 'applied', plan = NULL, applied_at = now(),
    summary = summary || jsonb_build_object('applied', jsonb_build_object(
      'created', created, 'filled', filled, 'linked', linked, 'skipped', skipped,
      'overQuota', over_quota))
  WHERE org_id = p_org_id AND id = p_import_id;

  RETURN jsonb_build_object('created', created, 'filled', filled, 'linked', linked,
    'skipped', skipped, 'overQuota', over_quota);
END
$$;
REVOKE ALL ON FUNCTION public.apply_customer_import(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_customer_import(text, text) TO authenticated;
REVOKE ALL ON FUNCTION private.import_target_mobile(text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.org_customer_with_tax_id(text, text, text) FROM PUBLIC;

-- The establishment completes the profile of a customer it registered: e-mail,
-- CPF and address. A customer with an account manages their own profile. A CPF
-- identifies one person, so within an establishment it belongs to one customer.
CREATE FUNCTION public.update_customer_profile(
  p_org_id text, p_customer_id text, p_email text, p_tax_id text, p_address jsonb)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target text;
  target_claimed timestamptz;
BEGIN
  IF NOT private.can(p_org_id, 'canManageCustomers') THEN
    RAISE EXCEPTION 'canManageCustomers required' USING ERRCODE = '42501';
  END IF;

  SELECT c.user_id, u.claimed_at INTO target, target_claimed
  FROM public.customers c JOIN public.users u ON u.uid = c.user_id
  WHERE c.org_id = p_org_id AND c.id = p_customer_id AND c.deactivated_at IS NULL;
  IF target IS NULL THEN
    RAISE EXCEPTION 'customer not found' USING ERRCODE = 'P0002';
  END IF;
  IF target_claimed IS NOT NULL THEN
    RAISE EXCEPTION 'customer manages their own profile' USING ERRCODE = '42501';
  END IF;

  IF nullif(p_tax_id, '') IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext('customer-tax-id:' || p_org_id || ':' || p_tax_id));
    IF private.org_customer_with_tax_id(p_org_id, p_tax_id, target) IS NOT NULL THEN
      RAISE EXCEPTION 'duplicate key value violates unique constraint "customers_org_tax_id_unique"'
        USING ERRCODE = '23505';
    END IF;
  END IF;

  UPDATE public.users SET
    email = nullif(btrim(p_email), ''),
    tax_identity = CASE WHEN nullif(p_tax_id, '') IS NULL THEN NULL
      ELSE jsonb_build_object('kind', 'individual', 'taxId', p_tax_id) END,
    address = nullif(p_address, 'null'::jsonb),
    updated_at = now()
  WHERE uid = target;
END
$$;
REVOKE ALL ON FUNCTION public.update_customer_profile(text, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_customer_profile(text, text, text, text, jsonb) TO authenticated;
