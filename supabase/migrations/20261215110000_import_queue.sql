-- Background reading of a customer import (private Edge Function data-import).
--
-- start_customer_import (owner) keeps the source session in Vault and queues
-- the work; a private worker drains the queue in short steps and turns the
-- import into a preview, deleting the session. The password never reaches the
-- database.
--
-- The worker is woken through pg_net with a dispatch token generated here and
-- kept in Vault: it only wakes the worker, which processes what is already
-- queued; the API keys never travel this way. A cron sweeps every 30 seconds:
-- wakes the worker for retries, fails a reading stuck for 15 minutes and drops
-- previews (personal data) after a day.

CREATE EXTENSION IF NOT EXISTS pgmq;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_cron;

SELECT pgmq.create('data_imports');

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'oilio_dispatch_token') THEN
    PERFORM vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'oilio_dispatch_token',
      'wakes the background workers; rotate with vault.update_secret');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'oilio_functions_url') THEN
    PERFORM vault.create_secret('http://kong:8000', 'oilio_functions_url',
      'base URL of the Edge Functions; production sets it on deploy');
  END IF;
END
$$;

CREATE FUNCTION private.vault_secret(p_name text) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = p_name
$$;

CREATE FUNCTION private.set_functions_url(p_url text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_url !~ '^https?://[^/]+$' THEN
    RAISE EXCEPTION 'invalid functions url' USING ERRCODE = '22023';
  END IF;
  PERFORM vault.update_secret(
    (SELECT id FROM vault.secrets WHERE name = 'oilio_functions_url'), p_url);
END
$$;

CREATE FUNCTION private.wake_import_worker() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM net.http_post(
    url := private.vault_secret('oilio_functions_url') || '/functions/v1/data-import',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-oilio-dispatch-token', private.vault_secret('oilio_dispatch_token')),
    body := '{}'::jsonb,
    timeout_milliseconds := 5000);
END
$$;

CREATE FUNCTION private.import_existing_customers(p_org_id text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'customerId', c.id,
    'claimed', u.claimed_at IS NOT NULL,
    'name', u.display_name,
    'mobile', u.mobile,
    'email', lower(u.email),
    'birthDate', u.birth_date,
    'taxId', CASE WHEN u.tax_identity->>'kind' = 'individual' THEN u.tax_identity->>'taxId' END,
    'hasAddress', u.address IS NOT NULL,
    'externalId', l.external_id)), '[]'::jsonb)
  FROM public.customers c
  JOIN public.users u ON u.uid = c.user_id
  LEFT JOIN public.import_links l ON l.org_id = c.org_id AND l.local_id = c.id
    AND l.source = 'cashbarber' AND l.entity = 'customers'
  WHERE c.org_id = p_org_id AND c.deactivated_at IS NULL
$$;

CREATE FUNCTION private.close_import_reading(
  p_org_id text, p_import_id text, p_status text, p_failure text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_secret uuid;
BEGIN
  SELECT token_secret_id INTO v_secret FROM public.data_imports
  WHERE org_id = p_org_id AND id = p_import_id AND status = 'reading' FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  UPDATE public.data_imports SET
    status = p_status,
    failure = p_failure,
    plan = CASE WHEN p_status = 'preview' THEN coalesce(plan, '[]'::jsonb) END,
    token_secret_id = NULL,
    updated_at = now()
  WHERE org_id = p_org_id AND id = p_import_id;
  IF v_secret IS NOT NULL THEN
    DELETE FROM vault.secrets WHERE id = v_secret;
  END IF;
END
$$;

-- The owner starts an import with the session the app got from the source.
CREATE FUNCTION public.start_customer_import(p_org_id text, p_session text, p_home_unit_id text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  new_import text := gen_random_uuid()::text;
  v_secret uuid;
BEGIN
  IF NOT private.is_owner(p_org_id) THEN
    RAISE EXCEPTION 'owner required' USING ERRCODE = '42501';
  END IF;
  IF nullif(btrim(p_session), '') IS NULL THEN
    RAISE EXCEPTION 'session required' USING ERRCODE = '22023';
  END IF;
  IF p_home_unit_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.units WHERE org_id = p_org_id AND id = p_home_unit_id) THEN
    RAISE EXCEPTION 'unit not found' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.data_imports WHERE org_id = p_org_id AND status = 'reading') THEN
    RAISE EXCEPTION 'an import is already reading' USING ERRCODE = '55006';
  END IF;

  v_secret := vault.create_secret(p_session, 'data-import:' || p_org_id || ':' || new_import,
    'source session of an import while it reads');
  INSERT INTO public.data_imports (org_id, id, source, entity, status, summary, home_unit_id,
    created_by, token_secret_id)
  VALUES (p_org_id, new_import, 'cashbarber', 'customers', 'reading', '{}', p_home_unit_id,
    private.current_uid(), v_secret);

  PERFORM pgmq.send('data_imports',
    jsonb_build_object('kind', 'list', 'orgId', p_org_id, 'importId', new_import));
  PERFORM private.wake_import_worker();
  RETURN new_import;
END
$$;

CREATE FUNCTION public.import_job_dispatch_token() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.vault_secret('oilio_dispatch_token')
$$;

CREATE FUNCTION public.import_job_take(p_visibility_seconds integer)
RETURNS TABLE (msg_id bigint, read_ct integer, message jsonb)
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT r.msg_id, r.read_ct, r.message FROM pgmq.read('data_imports', p_visibility_seconds, 1) r
$$;

CREATE FUNCTION public.import_job_done(p_msg_id bigint) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT pgmq.delete('data_imports', p_msg_id) AND true;
$$;

CREATE FUNCTION public.import_job_retry(p_msg_id bigint, p_delay_seconds integer) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT pgmq.set_vt('data_imports', p_msg_id, p_delay_seconds) IS NOT NULL;
$$;

CREATE FUNCTION public.import_job_context(p_org_id text, p_import_id text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'token', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE id = d.token_secret_id),
    'quotaLeft', private.customer_quota_left(d.org_id),
    'existing', private.import_existing_customers(d.org_id))
  FROM public.data_imports d
  WHERE d.org_id = p_org_id AND d.id = p_import_id AND d.status = 'reading'
$$;

CREATE FUNCTION public.import_job_save_plan(
  p_org_id text, p_import_id text, p_plan jsonb, p_summary jsonb, p_chunks jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  chunk jsonb;
  total integer := jsonb_array_length(p_chunks);
BEGIN
  UPDATE public.data_imports SET plan = p_plan, summary = p_summary,
    details_total = total, details_done = 0, updated_at = now()
  WHERE org_id = p_org_id AND id = p_import_id AND status = 'reading';
  IF NOT FOUND THEN
    RETURN;
  END IF;
  FOR chunk IN SELECT value FROM jsonb_array_elements(p_chunks) LOOP
    PERFORM pgmq.send('data_imports', jsonb_build_object(
      'kind', 'details', 'orgId', p_org_id, 'importId', p_import_id, 'externalIds', chunk));
  END LOOP;
  IF total = 0 THEN
    PERFORM private.close_import_reading(p_org_id, p_import_id, 'preview');
  END IF;
END
$$;

CREATE FUNCTION public.import_job_attach(p_org_id text, p_import_id text, p_addresses jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  done integer;
  total integer;
BEGIN
  UPDATE public.data_imports d SET
    plan = (
      SELECT coalesce(jsonb_agg(
        CASE WHEN p_addresses ? (op->>'externalId')
          THEN jsonb_set(op, '{address}', p_addresses->(op->>'externalId'))
          ELSE op END ORDER BY ord), '[]'::jsonb)
      FROM jsonb_array_elements(d.plan) WITH ORDINALITY AS e(op, ord)),
    details_done = least(d.details_done + 1, d.details_total),
    updated_at = now()
  WHERE d.org_id = p_org_id AND d.id = p_import_id AND d.status = 'reading' AND d.plan IS NOT NULL
  RETURNING d.details_done, d.details_total INTO done, total;
  IF FOUND AND done >= total THEN
    PERFORM private.close_import_reading(p_org_id, p_import_id, 'preview');
  END IF;
END
$$;

CREATE FUNCTION public.import_job_fail(p_org_id text, p_import_id text, p_failure text) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.close_import_reading(p_org_id, p_import_id, 'failed', p_failure);
$$;

CREATE FUNCTION private.sweep_data_imports() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  stuck record;
BEGIN
  FOR stuck IN SELECT org_id, id FROM public.data_imports
    WHERE status = 'reading' AND updated_at < now() - interval '15 minutes' LOOP
    PERFORM private.close_import_reading(stuck.org_id, stuck.id, 'failed', 'expired');
  END LOOP;

  UPDATE public.data_imports SET status = 'discarded', plan = NULL, updated_at = now()
  WHERE status = 'preview' AND updated_at < now() - interval '1 day';

  IF EXISTS (SELECT 1 FROM pgmq.q_data_imports WHERE vt <= now())
     AND NOT EXISTS (SELECT 1 FROM pgmq.q_data_imports WHERE vt > now() AND read_ct > 0) THEN
    PERFORM private.wake_import_worker();
  END IF;
END
$$;

SELECT cron.schedule('data-imports-sweep', '30 seconds', $$ SELECT private.sweep_data_imports() $$);

REVOKE ALL ON FUNCTION private.vault_secret(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.set_functions_url(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.wake_import_worker() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.import_existing_customers(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.close_import_reading(text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.sweep_data_imports() FROM PUBLIC;

REVOKE ALL ON FUNCTION public.start_customer_import(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.start_customer_import(text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.import_job_dispatch_token() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.import_job_take(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.import_job_done(bigint) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.import_job_retry(bigint, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.import_job_context(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.import_job_save_plan(text, text, jsonb, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.import_job_attach(text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.import_job_fail(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.import_job_dispatch_token() TO service_role;
GRANT EXECUTE ON FUNCTION public.import_job_take(integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.import_job_done(bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.import_job_retry(bigint, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.import_job_context(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.import_job_save_plan(text, text, jsonb, jsonb, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.import_job_attach(text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.import_job_fail(text, text, text) TO service_role;
