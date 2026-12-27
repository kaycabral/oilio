-- Google Business Profile per unit (#267, phase 2). Oilio is the source of
-- truth: hours (weekly + unit closures), phone, website and description are
-- pushed to the chosen Google location, and the booking page is published as
-- the "Agendar" action link. Edits made on Google are overwritten on the next
-- sync.
--
-- Connecting: start_google_business_connect (unit managers) issues a one-use
-- OAuth state; the google-business Edge Function receives Google's callback,
-- exchanges the code and calls google_business_complete_connect (service_role)
-- with the refresh token, kept in Vault, and the locations the account manages.
-- The manager then picks one (choose_google_business_location).
--
-- Sync: any change to what Google shows marks the connection pending and wakes
-- the Edge Function through pg_net (dispatch token); a cron wakes it again for
-- retries and re-requests every connection daily, so Google edits are undone.
--
-- Disconnect (disconnect_google_business) revokes the token at Google and
-- deletes it from Vault; deleting the unit or the org does the same (LGPD).
-- Without the Google app credentials on the Edge Function nothing leaves the
-- database: the app hides the section and the function refuses to run.

CREATE TABLE public.unit_google_business (
  org_id text NOT NULL,
  unit_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('choosing', 'connected')),
  available_locations jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(available_locations) = 'array'),
  location_name text CHECK (location_name ~ '^locations/[0-9]+$'),
  location_title text CHECK (char_length(location_title) <= 200),
  website_uri text CHECK (website_uri IS NULL OR (char_length(website_uri) <= 500 AND website_uri ~ '^https?://[^[:space:]]+$')),
  description text CHECK (char_length(description) <= 750),
  action_link_name text,
  sync_requested_at timestamptz,
  synced_at timestamptz,
  last_error text CHECK (char_length(last_error) <= 500),
  connected_by_uid text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, unit_id),
  CONSTRAINT unit_google_business_unit_fk FOREIGN KEY (org_id, unit_id) REFERENCES public.units(org_id, id) ON DELETE CASCADE,
  CONSTRAINT unit_google_business_connected_has_location CHECK (status <> 'connected' OR location_name IS NOT NULL)
);

CREATE INDEX unit_google_business_pending_idx ON public.unit_google_business (sync_requested_at)
  WHERE sync_requested_at IS NOT NULL;

CREATE TRIGGER touch_updated_at BEFORE INSERT OR UPDATE ON public.unit_google_business
  FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

CREATE TABLE private.google_business_tokens (
  org_id text NOT NULL,
  unit_id text NOT NULL,
  secret_id uuid NOT NULL,
  PRIMARY KEY (org_id, unit_id),
  FOREIGN KEY (org_id, unit_id) REFERENCES public.unit_google_business(org_id, unit_id) ON DELETE CASCADE
);

CREATE TABLE private.google_business_oauth_states (
  state_hash text PRIMARY KEY,
  org_id text NOT NULL,
  unit_id text NOT NULL,
  uid text NOT NULL,
  expires_at timestamptz NOT NULL
);

ALTER TABLE public.unit_google_business ENABLE ROW LEVEL SECURITY;

CREATE POLICY "unit_google_business: managers read" ON public.unit_google_business
  FOR SELECT TO authenticated
  USING (private.can(org_id, 'canManageOperators') AND private.can_access_unit(org_id, unit_id));
CREATE POLICY "unit_google_business: managers update" ON public.unit_google_business
  FOR UPDATE TO authenticated
  USING (private.can(org_id, 'canManageOperators') AND private.can_access_unit(org_id, unit_id))
  WITH CHECK (private.can(org_id, 'canManageOperators') AND private.can_access_unit(org_id, unit_id));

REVOKE ALL ON public.unit_google_business FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.unit_google_business TO authenticated;
GRANT UPDATE (website_uri, description) ON public.unit_google_business TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.unit_google_business TO service_role;

CREATE FUNCTION private.wake_google_business_sync() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_url text := private.vault_secret('oilio_functions_url');
  v_token text := private.vault_secret('oilio_dispatch_token');
BEGIN
  IF v_url IS NULL OR v_url = '' OR v_token IS NULL THEN
    RETURN false;
  END IF;
  PERFORM net.http_post(
    url := v_url || '/functions/v1/google-business',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-oilio-dispatch-token', v_token),
    body := '{"action":"sync"}'::jsonb,
    timeout_milliseconds := 60000);
  RETURN true;
END
$$;

CREATE FUNCTION private.request_google_business_sync(p_org_id text, p_unit_id text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.unit_google_business SET sync_requested_at = now()
  WHERE org_id = p_org_id AND unit_id = p_unit_id AND status = 'connected';
  IF FOUND THEN
    PERFORM private.wake_google_business_sync();
  END IF;
END
$$;

CREATE FUNCTION private.google_business_unit_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_TABLE_NAME = 'units' THEN
    IF (OLD.agenda, OLD.mobile, OLD.slug, OLD.timezone, OLD.public_visible, OLD.archived_at)
       IS DISTINCT FROM (NEW.agenda, NEW.mobile, NEW.slug, NEW.timezone, NEW.public_visible, NEW.archived_at) THEN
      PERFORM private.request_google_business_sync(NEW.org_id, NEW.id);
    END IF;
    RETURN NULL;
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.member_operation_id IS NULL THEN
    PERFORM private.request_google_business_sync(OLD.org_id, OLD.unit_id);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.member_operation_id IS NULL THEN
    PERFORM private.request_google_business_sync(NEW.org_id, NEW.unit_id);
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER google_business_sync AFTER UPDATE ON public.units
  FOR EACH ROW EXECUTE FUNCTION private.google_business_unit_changed();
CREATE TRIGGER google_business_sync AFTER INSERT OR UPDATE OR DELETE ON public.agenda_blocks
  FOR EACH ROW EXECUTE FUNCTION private.google_business_unit_changed();

CREATE FUNCTION private.google_business_profile_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'connected'
     AND (OLD.website_uri, OLD.description) IS DISTINCT FROM (NEW.website_uri, NEW.description) THEN
    NEW.sync_requested_at := now();
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER google_business_profile_changed BEFORE UPDATE ON public.unit_google_business
  FOR EACH ROW EXECUTE FUNCTION private.google_business_profile_changed();

CREATE FUNCTION private.google_business_profile_woken() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.sync_requested_at IS NOT NULL AND NEW.sync_requested_at IS DISTINCT FROM OLD.sync_requested_at THEN
    PERFORM private.wake_google_business_sync();
  END IF;
  RETURN NULL;
END
$$;

CREATE TRIGGER google_business_profile_woken AFTER UPDATE OF website_uri, description ON public.unit_google_business
  FOR EACH ROW EXECUTE FUNCTION private.google_business_profile_woken();

CREATE FUNCTION private.forget_google_business_token() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_token text;
BEGIN
  SELECT decrypted_secret INTO v_token FROM vault.decrypted_secrets WHERE id = OLD.secret_id;
  IF v_token IS NOT NULL THEN
    PERFORM net.http_post(
      url := 'https://oauth2.googleapis.com/revoke',
      params := jsonb_build_object('token', v_token),
      body := '{}'::jsonb,
      timeout_milliseconds := 10000);
  END IF;
  DELETE FROM vault.secrets WHERE id = OLD.secret_id;
  RETURN OLD;
END
$$;

CREATE TRIGGER forget_google_business_token AFTER DELETE ON private.google_business_tokens
  FOR EACH ROW EXECUTE FUNCTION private.forget_google_business_token();

CREATE FUNCTION private.assert_google_business_manager(p_unit_id text) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_org_id text;
BEGIN
  SELECT u.org_id INTO v_org_id FROM public.units u
  WHERE u.id = p_unit_id AND u.archived_at IS NULL
    AND private.can(u.org_id, 'canManageOperators') AND private.can_access_unit(u.org_id, u.id);
  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'unit not found' USING ERRCODE = '42501';
  END IF;
  RETURN v_org_id;
END
$$;

CREATE FUNCTION public.start_google_business_connect(p_unit_id text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_org_id text := private.assert_google_business_manager(p_unit_id);
  v_state text := encode(extensions.gen_random_bytes(32), 'hex');
BEGIN
  DELETE FROM private.google_business_oauth_states WHERE expires_at < now();
  INSERT INTO private.google_business_oauth_states (state_hash, org_id, unit_id, uid, expires_at)
  VALUES (encode(extensions.digest(v_state, 'sha256'), 'hex'), v_org_id, p_unit_id,
          private.current_uid(), now() + interval '15 minutes');
  RETURN v_state;
END
$$;

CREATE FUNCTION public.google_business_complete_connect(
  p_state text, p_refresh_token text, p_locations jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_state private.google_business_oauth_states;
  v_secret_id uuid;
BEGIN
  DELETE FROM private.google_business_oauth_states
  WHERE state_hash = encode(extensions.digest(coalesce(p_state, ''), 'sha256'), 'hex')
  RETURNING * INTO v_state;
  IF v_state.state_hash IS NULL OR v_state.expires_at < now() THEN
    RAISE EXCEPTION 'invalid state' USING ERRCODE = '22023';
  END IF;
  IF coalesce(p_refresh_token, '') = '' OR jsonb_typeof(p_locations) <> 'array' THEN
    RAISE EXCEPTION 'invalid grant' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.unit_google_business WHERE org_id = v_state.org_id AND unit_id = v_state.unit_id;
  INSERT INTO public.unit_google_business (org_id, unit_id, status, available_locations, connected_by_uid)
  VALUES (v_state.org_id, v_state.unit_id, 'choosing', p_locations, v_state.uid);
  v_secret_id := vault.create_secret(p_refresh_token, 'google_business_' || v_state.org_id || '_' || v_state.unit_id
    || '_' || encode(extensions.gen_random_bytes(4), 'hex'), 'Google Business Profile refresh token');
  INSERT INTO private.google_business_tokens (org_id, unit_id, secret_id)
  VALUES (v_state.org_id, v_state.unit_id, v_secret_id);
  RETURN jsonb_build_object('orgId', v_state.org_id, 'unitId', v_state.unit_id);
END
$$;

CREATE FUNCTION public.choose_google_business_location(p_unit_id text, p_location_name text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_org_id text := private.assert_google_business_manager(p_unit_id);
  v_title text;
BEGIN
  SELECT l->>'title' INTO v_title
  FROM public.unit_google_business g, jsonb_array_elements(g.available_locations) l
  WHERE g.org_id = v_org_id AND g.unit_id = p_unit_id AND l->>'name' = p_location_name;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'location not available' USING ERRCODE = '22023';
  END IF;
  UPDATE public.unit_google_business
  SET status = 'connected', location_name = p_location_name, location_title = left(v_title, 200),
      action_link_name = NULL, last_error = NULL, sync_requested_at = now()
  WHERE org_id = v_org_id AND unit_id = p_unit_id;
  PERFORM private.wake_google_business_sync();
END
$$;

CREATE FUNCTION public.disconnect_google_business(p_unit_id text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_org_id text := private.assert_google_business_manager(p_unit_id);
BEGIN
  DELETE FROM public.unit_google_business WHERE org_id = v_org_id AND unit_id = p_unit_id;
END
$$;

CREATE FUNCTION public.google_business_sync_take(p_limit integer) RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'orgId', g.org_id,
    'unitId', g.unit_id,
    'requestedAt', g.sync_requested_at,
    'locationName', g.location_name,
    'actionLinkName', g.action_link_name,
    'websiteUri', g.website_uri,
    'description', g.description,
    'timezone', u.timezone,
    'agenda', u.agenda,
    'mobile', u.mobile,
    'bookable', coalesce(u.public_visible, false) AND u.archived_at IS NULL AND u.agenda_mode = 'appointment',
    'orgSlug', o.slug,
    'unitSlug', u.slug,
    'closures', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('startAt', b.block->>'startAt', 'endAt', b.block->>'endAt')), '[]'::jsonb)
      FROM public.agenda_blocks b
      WHERE b.org_id = g.org_id AND b.unit_id = g.unit_id AND b.member_operation_id IS NULL
        AND b.kind = 'one_off' AND (b.block->>'endAt')::timestamptz > now()),
    'refreshToken', (SELECT s.decrypted_secret FROM private.google_business_tokens t
      JOIN vault.decrypted_secrets s ON s.id = t.secret_id
      WHERE t.org_id = g.org_id AND t.unit_id = g.unit_id)
  )), '[]'::jsonb)
  FROM (
    SELECT * FROM public.unit_google_business
    WHERE status = 'connected' AND sync_requested_at IS NOT NULL
    ORDER BY sync_requested_at
    LIMIT greatest(1, least(p_limit, 50))
  ) g
  JOIN public.units u ON u.org_id = g.org_id AND u.id = g.unit_id
  JOIN public.orgs o ON o.org_id = g.org_id
$$;

CREATE FUNCTION public.google_business_sync_done(
  p_org_id text, p_unit_id text, p_requested_at timestamptz, p_error text, p_action_link_name text
) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.unit_google_business
  SET synced_at = CASE WHEN p_error IS NULL THEN now() ELSE synced_at END,
      last_error = left(p_error, 500),
      action_link_name = CASE WHEN p_error IS NULL THEN p_action_link_name ELSE action_link_name END,
      sync_requested_at = CASE
        WHEN sync_requested_at IS DISTINCT FROM p_requested_at THEN sync_requested_at
        WHEN p_error IS NULL THEN NULL
        ELSE sync_requested_at END
  WHERE org_id = p_org_id AND unit_id = p_unit_id
$$;

CREATE FUNCTION private.sweep_google_business(p_resync_all boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_resync_all THEN
    UPDATE public.unit_google_business SET sync_requested_at = now()
    WHERE status = 'connected' AND sync_requested_at IS NULL;
  END IF;
  DELETE FROM private.google_business_oauth_states WHERE expires_at < now();
  IF EXISTS (SELECT 1 FROM public.unit_google_business WHERE status = 'connected' AND sync_requested_at IS NOT NULL) THEN
    RETURN private.wake_google_business_sync();
  END IF;
  RETURN false;
END
$$;

REVOKE ALL ON FUNCTION private.wake_google_business_sync() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.request_google_business_sync(text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.google_business_unit_changed() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.google_business_profile_changed() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.google_business_profile_woken() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.forget_google_business_token() FROM PUBLIC;
REVOKE ALL ON FUNCTION private.assert_google_business_manager(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.sweep_google_business(boolean) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.start_google_business_connect(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_google_business_connect(text) TO authenticated;
REVOKE ALL ON FUNCTION public.choose_google_business_location(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.choose_google_business_location(text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.disconnect_google_business(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.disconnect_google_business(text) TO authenticated;
REVOKE ALL ON FUNCTION public.google_business_complete_connect(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.google_business_complete_connect(text, text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.google_business_sync_take(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.google_business_sync_take(integer) TO service_role;
REVOKE ALL ON FUNCTION public.google_business_sync_done(text, text, timestamptz, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.google_business_sync_done(text, text, timestamptz, text, text) TO service_role;

SELECT cron.schedule('google-business-retry', '*/10 * * * *',
  $$ SELECT private.sweep_google_business(false) $$);
SELECT cron.schedule('google-business-resync', '40 6 * * *',
  $$ SELECT private.sweep_google_business(true) $$);
