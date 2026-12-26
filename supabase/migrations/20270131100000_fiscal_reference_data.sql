-- Fiscal reference data that changes with legislation (#527).
--
-- fiscal_reference_datasets is the inventory: every dataset the fiscal flows
-- depend on, its official source, format, owner, whether updates are applied
-- automatically, when it was last verified and how often it must be verified
-- again. A daily check flags each dataset whose next review is due (or that
-- was never verified) and logs it in fiscal_reference_events, which also logs
-- every automatic sync.
--
-- The NCM table is synced automatically from the Portal Único Siscomex
-- ("vigente" JSON) by the fiscal-sync Edge Function, woken daily by pg_cron.
-- Each sync is atomic: codes added, removed (kept with valid_to and
-- removed_at, never deleted) and with a new description are logged per code in
-- fiscal_ncm_changes. A feed that would remove more than 2% of the active codes
-- or that is too small is held for human review instead of applied.

CREATE TABLE public.fiscal_reference_datasets (
  key text NOT NULL,
  name text NOT NULL,
  kind text NOT NULL,
  used_in text NOT NULL,
  source text NOT NULL,
  source_url text NOT NULL,
  format text NOT NULL,
  change_frequency text NOT NULL,
  owner text NOT NULL,
  review_interval interval NOT NULL,
  last_verified_on date,
  next_review_on date GENERATED ALWAYS AS ((last_verified_on + review_interval)::date) STORED,
  overdue_since date,
  last_synced_at timestamptz,
  last_sync_status text,
  source_version text,
  source_hash text,
  note text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fiscal_reference_datasets_pkey PRIMARY KEY (key),
  CONSTRAINT fiscal_reference_datasets_key_shape CHECK (key ~ '^[a-z][a-z0-9_]*$'),
  CONSTRAINT fiscal_reference_datasets_kind CHECK (kind IN ('automated', 'monitored')),
  CONSTRAINT fiscal_reference_datasets_interval CHECK (review_interval >= interval '1 day'),
  CONSTRAINT fiscal_reference_datasets_sync_status CHECK (
    last_sync_status IS NULL OR last_sync_status IN ('applied', 'unchanged', 'held', 'failed'))
);

CREATE TABLE public.fiscal_reference_events (
  id bigint GENERATED ALWAYS AS IDENTITY,
  dataset_key text NOT NULL REFERENCES public.fiscal_reference_datasets (key),
  kind text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fiscal_reference_events_pkey PRIMARY KEY (id),
  CONSTRAINT fiscal_reference_events_kind CHECK (
    kind IN ('applied', 'unchanged', 'held', 'failed', 'overdue', 'verified'))
);
CREATE INDEX fiscal_reference_events_dataset_idx
  ON public.fiscal_reference_events (dataset_key, created_at DESC);

CREATE TABLE public.fiscal_ncm_codes (
  code text NOT NULL,
  description text NOT NULL,
  valid_from date NOT NULL,
  valid_to date,
  start_act text,
  removed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fiscal_ncm_codes_pkey PRIMARY KEY (code),
  CONSTRAINT fiscal_ncm_codes_code_shape CHECK (code ~ '^[0-9]{8}$'),
  CONSTRAINT fiscal_ncm_codes_validity CHECK (valid_to IS NULL OR valid_to >= valid_from),
  CONSTRAINT fiscal_ncm_codes_removed_closed CHECK (removed_at IS NULL OR valid_to IS NOT NULL)
);

CREATE TABLE public.fiscal_ncm_changes (
  id bigint GENERATED ALWAYS AS IDENTITY,
  code text NOT NULL,
  change text NOT NULL,
  previous_description text,
  description text,
  source_version text NOT NULL,
  detected_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fiscal_ncm_changes_pkey PRIMARY KEY (id),
  CONSTRAINT fiscal_ncm_changes_code_shape CHECK (code ~ '^[0-9]{8}$'),
  CONSTRAINT fiscal_ncm_changes_change CHECK (change IN ('added', 'removed', 'changed', 'restored'))
);
CREATE INDEX fiscal_ncm_changes_code_idx ON public.fiscal_ncm_changes (code, detected_at DESC);

CREATE TRIGGER touch_updated_at BEFORE INSERT OR UPDATE ON public.fiscal_reference_datasets
  FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();
CREATE TRIGGER touch_updated_at BEFORE INSERT OR UPDATE ON public.fiscal_ncm_codes
  FOR EACH ROW EXECUTE FUNCTION private.touch_updated_at();

ALTER TABLE public.fiscal_reference_datasets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_reference_datasets FORCE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_reference_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_reference_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_ncm_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_ncm_codes FORCE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_ncm_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fiscal_ncm_changes FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.fiscal_reference_datasets, public.fiscal_reference_events,
  public.fiscal_ncm_codes, public.fiscal_ncm_changes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fiscal_reference_datasets,
  public.fiscal_reference_events, public.fiscal_ncm_codes, public.fiscal_ncm_changes TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.fiscal_reference_events_id_seq,
  public.fiscal_ncm_changes_id_seq TO service_role;

GRANT SELECT ON public.fiscal_ncm_codes TO anon, authenticated;
CREATE POLICY "fiscal_ncm_codes: everyone reads" ON public.fiscal_ncm_codes
  FOR SELECT TO anon, authenticated USING (true);

INSERT INTO public.fiscal_reference_datasets
  (key, name, kind, used_in, source, source_url, format, change_frequency, owner,
   review_interval, last_verified_on, note)
VALUES
  ('ncm', 'Tabela NCM (códigos e descrições)', 'automated', 'products, NF-e/NFC-e',
   'Portal Único Siscomex (Resoluções Gecex)',
   'https://portalunico.siscomex.gov.br/classif/api/publico/nomenclatura/download/json?perfil=PUBLICO',
   'JSON', 'several times a year', 'fiscal-sync Edge Function', interval '3 days', NULL,
   'Synced daily into fiscal_ncm_codes. A feed removing more than 2% of the active codes is held for review.'),
  ('cest', 'CEST e segmentos', 'monitored', 'products, ICMS-ST',
   'Convênio ICMS 142/2018 e alterações (CONFAZ/DOU)',
   'https://www.confaz.fazenda.gov.br/legislacao/convenios/2018/CV142_18', 'HTML',
   'a few times a year', 'fiscal', interval '3 months', NULL,
   'src/features/catalog/core/cest-table.ts'),
  ('st_rules_am', 'Lista de ICMS-ST do Amazonas (+ MVA, exclusões)', 'monitored', 'CFOP/CSOSN/CEST per product',
   'Lei AM 6.108/2022, Anexos III a XXVI, e alterações',
   'https://sistemas.sefaz.am.gov.br/get/Normas.do', 'HTML/PDF', 'irregular', 'fiscal',
   interval '3 months', (SELECT max(reviewed_on) FROM public.fiscal_st_rules WHERE uf = 'AM'),
   'fiscal_st_rules; a change is a new row with its validity, by migration.'),
  ('difal_rates', 'Alíquota interna modal e FCP por UF', 'monitored', 'DIFAL, own ICMS',
   'Leis estaduais / RICMS de cada UF', 'https://www.confaz.fazenda.gov.br/legislacao', 'HTML/PDF',
   'usually at year turn (noventena)', 'fiscal', interval '6 months',
   (SELECT max(reviewed_on) FROM public.fiscal_difal_rates),
   'fiscal_difal_rates; review every UF in December/January. Pending: SE PL 246/2026 (20,5%).'),
  ('interstate_rates', 'Alíquotas interestaduais', 'monitored', 'DIFAL',
   'Resoluções do Senado 22/1989 e 13/2012',
   'https://legis.senado.leg.br/norma/590434', 'HTML', 'rarely', 'fiscal', interval '1 year', NULL, NULL),
  ('state_benefits', 'Benefícios e reduções de base por UF e produto', 'monitored', 'ICMS calculation',
   'RICMS de cada UF', 'https://www.confaz.fazenda.gov.br/legislacao', 'HTML/PDF', 'irregular', 'fiscal',
   interval '6 months', NULL, NULL),
  ('simples_nacional', 'Simples Nacional (anexos, faixas, fator R, CSOSN)', 'monitored',
   'company regime, ISS/ICMS in the Simples', 'LC 123/2006, Resolução CGSN 140/2018',
   'http://normas.receita.fazenda.gov.br/sijut2consulta/link.action?idAto=92278', 'HTML', 'yearly',
   'fiscal', interval '1 year', NULL, NULL),
  ('ibs_cbs', 'Reforma tributária: IBS/CBS (alíquotas, cClassTrib, CST, cronograma)', 'monitored',
   'NF-e/NFC-e/NFS-e', 'EC 132/2023, LC 214/2025, Notas Técnicas do Portal NF-e',
   'https://www.nfe.fazenda.gov.br/portal/listaConteudo.aspx?tipoConteudo=04BIflQt1aY=', 'HTML/PDF',
   'frequent until 2033', 'fiscal', interval '1 month', NULL, NULL),
  ('nfe_layout', 'Leiaute NF-e/NFC-e (schemas, regras, rejeições)', 'monitored', 'XML assembly',
   'Notas Técnicas do Portal NF-e (MOC)',
   'https://www.nfe.fazenda.gov.br/portal/listaConteudo.aspx?tipoConteudo=04BIflQt1aY=', 'HTML/PDF/XSD',
   'several times a year', 'engineering', interval '1 month', NULL, NULL),
  ('sefaz_endpoints', 'Endpoints dos web services (autorização, eventos, SVC, CCG)', 'monitored', 'transport',
   'Portal NF-e / SEFAZ de cada UF',
   'https://www.nfe.fazenda.gov.br/portal/WebServices.aspx', 'HTML', 'occasional', 'engineering',
   interval '3 months', NULL, NULL),
  ('danfe_qrcode', 'QR Code e DANFE/DANFCE (versões do manual)', 'monitored', 'printing',
   'Manual DANFE NFC-e / Notas Técnicas', 'https://www.nfce.fazenda.gov.br/portal/', 'PDF', 'occasional',
   'engineering', interval '3 months', NULL, NULL),
  ('ibpt', 'Tributos aproximados (Lei 12.741/2012, IBPT)', 'monitored', 'receipt information',
   'IBPT (tabela semestral)', 'https://deolhonoimposto.ibpt.org.br/', 'CSV', 'every six months',
   'fiscal', interval '6 months', NULL, NULL),
  ('nfse_national', 'NFS-e nacional: leiaute, regras, adesão de municípios, ISS', 'monitored', 'NFS-e',
   'Portal NFS-e nacional, parâmetros municipais do ADN', 'https://www.gov.br/nfse/', 'HTML/API',
   'frequent', 'engineering', interval '1 month', NULL, NULL),
  ('service_codes', 'Lista de serviços LC 116 / cTribNac / NBS', 'monitored', 'NFS-e',
   'LC 116/2003, tabelas da NFS-e nacional', 'https://www.gov.br/nfse/', 'XLSX', 'occasional', 'fiscal',
   interval '6 months', NULL, NULL),
  ('cfop', 'Tabela CFOP', 'monitored', 'NF-e/NFC-e', 'Convênio s/nº 1970 / Ajustes SINIEF',
   'https://www.confaz.fazenda.gov.br/legislacao/ajustes', 'HTML', 'rarely', 'fiscal',
   interval '1 year', NULL, NULL),
  ('gtin_rules', 'Validação de GTIN (CCG, NT 2021.003)', 'monitored', 'products, NF-e/NFC-e',
   'NT 2021.003 e atualizações',
   'https://www.nfe.fazenda.gov.br/portal/listaConteudo.aspx?tipoConteudo=04BIflQt1aY=', 'PDF',
   'by schedule', 'engineering', interval '3 months', NULL, NULL);

CREATE FUNCTION public.sync_fiscal_ncm(
  p_source_version text, p_source_hash text, p_codes jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_dataset public.fiscal_reference_datasets;
  v_incoming integer;
  v_active integer;
  v_removed integer;
  v_added integer;
  v_changed integer;
  v_restored integer;
  v_in_use integer;
  v_detail jsonb;
BEGIN
  IF jsonb_typeof(p_codes) IS DISTINCT FROM 'array' OR coalesce(p_source_version, '') = ''
    OR coalesce(p_source_hash, '') = '' THEN
    RAISE EXCEPTION 'version, hash and codes are required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_dataset FROM public.fiscal_reference_datasets WHERE key = 'ncm' FOR UPDATE;

  IF v_dataset.source_hash = p_source_hash THEN
    UPDATE public.fiscal_reference_datasets
    SET last_synced_at = now(), last_sync_status = 'unchanged', last_verified_on = current_date,
        overdue_since = NULL, updated_at = now()
    WHERE key = 'ncm';
    v_detail := jsonb_build_object('version', p_source_version);
    INSERT INTO public.fiscal_reference_events (dataset_key, kind, detail) VALUES ('ncm', 'unchanged', v_detail);
    RETURN v_detail || jsonb_build_object('status', 'unchanged');
  END IF;

  IF to_regclass('pg_temp.incoming') IS NOT NULL THEN
    DROP TABLE pg_temp.incoming;
  END IF;
  CREATE TEMP TABLE incoming ON COMMIT DROP AS
  SELECT DISTINCT ON (e ->> 'code')
    e ->> 'code' AS code, btrim(e ->> 'description') AS description,
    (e ->> 'validFrom')::date AS valid_from, (e ->> 'validTo')::date AS valid_to, e ->> 'act' AS start_act
  FROM jsonb_array_elements(p_codes) e
  ORDER BY e ->> 'code';

  IF EXISTS (SELECT 1 FROM incoming WHERE code IS NULL OR code !~ '^[0-9]{8}$'
      OR coalesce(description, '') = '' OR valid_from IS NULL) THEN
    RAISE EXCEPTION 'every code needs 8 digits, a description and its start' USING ERRCODE = '22023';
  END IF;

  SELECT count(*) INTO v_incoming FROM incoming;
  SELECT count(*) INTO v_active FROM public.fiscal_ncm_codes WHERE removed_at IS NULL;
  SELECT count(*) INTO v_removed FROM public.fiscal_ncm_codes c
  WHERE c.removed_at IS NULL AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.code = c.code);

  IF v_incoming < 5000 OR (v_active > 0 AND v_removed > v_active * 0.02) THEN
    v_detail := jsonb_build_object('version', p_source_version, 'incoming', v_incoming,
      'active', v_active, 'wouldRemove', v_removed);
    UPDATE public.fiscal_reference_datasets
    SET last_synced_at = now(), last_sync_status = 'held', updated_at = now()
    WHERE key = 'ncm';
    INSERT INTO public.fiscal_reference_events (dataset_key, kind, detail) VALUES ('ncm', 'held', v_detail);
    RETURN v_detail || jsonb_build_object('status', 'held');
  END IF;

  WITH gone AS (
    UPDATE public.fiscal_ncm_codes c
    SET removed_at = now(), valid_to = greatest(c.valid_from, current_date - 1), updated_at = now()
    WHERE c.removed_at IS NULL AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.code = c.code)
    RETURNING c.code, c.description
  ), logged AS (
    INSERT INTO public.fiscal_ncm_changes (code, change, previous_description, source_version)
    SELECT code, 'removed', description, p_source_version FROM gone
    RETURNING 1
  )
  SELECT count(*) INTO v_removed FROM logged;

  INSERT INTO public.fiscal_ncm_changes (code, change, previous_description, description, source_version)
  SELECT i.code,
    CASE WHEN c.code IS NULL THEN 'added' WHEN c.removed_at IS NOT NULL THEN 'restored' ELSE 'changed' END,
    c.description, i.description, p_source_version
  FROM incoming i
  LEFT JOIN public.fiscal_ncm_codes c ON c.code = i.code
  WHERE c.code IS NULL OR c.removed_at IS NOT NULL OR c.description IS DISTINCT FROM i.description;

  SELECT count(*) FILTER (WHERE c.code IS NULL),
    count(*) FILTER (WHERE c.removed_at IS NOT NULL),
    count(*) FILTER (WHERE c.code IS NOT NULL AND c.removed_at IS NULL AND c.description IS DISTINCT FROM i.description)
  INTO v_added, v_restored, v_changed
  FROM incoming i LEFT JOIN public.fiscal_ncm_codes c ON c.code = i.code;

  INSERT INTO public.fiscal_ncm_codes (code, description, valid_from, valid_to, start_act)
  SELECT code, description, valid_from, valid_to, start_act FROM incoming
  ON CONFLICT (code) DO UPDATE
  SET description = excluded.description, valid_from = excluded.valid_from,
      valid_to = excluded.valid_to, start_act = excluded.start_act, removed_at = NULL, updated_at = now()
  WHERE (fiscal_ncm_codes.description, fiscal_ncm_codes.valid_from, fiscal_ncm_codes.valid_to,
         fiscal_ncm_codes.start_act, fiscal_ncm_codes.removed_at)
    IS DISTINCT FROM (excluded.description, excluded.valid_from, excluded.valid_to, excluded.start_act, NULL);

  SELECT count(*) INTO v_in_use FROM public.catalog_items ci
  JOIN public.fiscal_ncm_codes c ON c.code = ci.ncm
  WHERE c.removed_at IS NOT NULL AND ci.archived_at IS NULL;

  v_detail := jsonb_build_object('version', p_source_version, 'incoming', v_incoming, 'added', v_added,
    'removed', v_removed, 'changed', v_changed, 'restored', v_restored, 'catalogItemsOnRemovedCodes', v_in_use);
  UPDATE public.fiscal_reference_datasets
  SET last_synced_at = now(), last_sync_status = 'applied', last_verified_on = current_date,
      overdue_since = NULL, source_version = p_source_version, source_hash = p_source_hash, updated_at = now()
  WHERE key = 'ncm';
  INSERT INTO public.fiscal_reference_events (dataset_key, kind, detail) VALUES ('ncm', 'applied', v_detail);
  RETURN v_detail || jsonb_build_object('status', 'applied');
END
$$;

CREATE FUNCTION public.record_fiscal_sync_failure(p_dataset_key text, p_error text) RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  UPDATE public.fiscal_reference_datasets
  SET last_synced_at = now(), last_sync_status = 'failed', updated_at = now()
  WHERE key = p_dataset_key;
  INSERT INTO public.fiscal_reference_events (dataset_key, kind, detail)
  VALUES (p_dataset_key, 'failed', jsonb_build_object('error', left(p_error, 500)));
$$;

CREATE FUNCTION private.mark_fiscal_dataset_verified(
  p_dataset_key text, p_verified_on date DEFAULT current_date, p_note text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_verified_on IS NULL OR p_verified_on > current_date THEN
    RAISE EXCEPTION 'verified_on must be a past date' USING ERRCODE = '22023';
  END IF;
  UPDATE public.fiscal_reference_datasets
  SET last_verified_on = p_verified_on, overdue_since = NULL, note = coalesce(p_note, note), updated_at = now()
  WHERE key = p_dataset_key;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown dataset %', p_dataset_key USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.fiscal_reference_events (dataset_key, kind, detail)
  VALUES (p_dataset_key, 'verified', jsonb_build_object('verifiedOn', p_verified_on, 'note', p_note));
END
$$;

CREATE FUNCTION private.check_fiscal_reference_datasets(p_today date DEFAULT current_date)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_flagged integer;
BEGIN
  UPDATE public.fiscal_reference_datasets
  SET overdue_since = NULL, updated_at = now()
  WHERE overdue_since IS NOT NULL AND next_review_on >= p_today;

  WITH flagged AS (
    UPDATE public.fiscal_reference_datasets
    SET overdue_since = p_today, updated_at = now()
    WHERE overdue_since IS NULL AND (next_review_on IS NULL OR next_review_on < p_today)
    RETURNING key, last_verified_on, next_review_on
  ), logged AS (
    INSERT INTO public.fiscal_reference_events (dataset_key, kind, detail)
    SELECT key, 'overdue', jsonb_build_object('lastVerifiedOn', last_verified_on, 'nextReviewOn', next_review_on)
    FROM flagged
    RETURNING 1
  )
  SELECT count(*)::integer INTO v_flagged FROM logged;
  RETURN v_flagged;
END
$$;

CREATE FUNCTION private.wake_fiscal_reference_sync() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_url text := private.vault_secret('oilio_functions_url');
BEGIN
  IF v_url IS NULL OR v_url = '' THEN
    RETURN false;
  END IF;
  PERFORM net.http_post(
    url := v_url || '/functions/v1/fiscal-sync',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
  RETURN true;
END
$$;

REVOKE ALL ON FUNCTION public.sync_fiscal_ncm(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sync_fiscal_ncm(text, text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.record_fiscal_sync_failure(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_fiscal_sync_failure(text, text) TO service_role;
REVOKE ALL ON FUNCTION private.mark_fiscal_dataset_verified(text, date, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.check_fiscal_reference_datasets(date) FROM PUBLIC;
REVOKE ALL ON FUNCTION private.wake_fiscal_reference_sync() FROM PUBLIC;

SELECT cron.schedule('fiscal-reference-sync', '0 9 * * *',
  $$ SELECT private.wake_fiscal_reference_sync() $$);
SELECT cron.schedule('fiscal-reference-check', '30 9 * * *',
  $$ SELECT private.check_fiscal_reference_datasets() $$);
