-- Product enrichment: what each external source said about a GTIN, the lookup
-- queue the scan flow feeds, and the consensus score that guards the name in the
-- shared base (a name is only replaced by a better-scored one).

ALTER TABLE public.products
  ADD COLUMN name_score smallint NOT NULL DEFAULT 0,
  ADD COLUMN name_leftovers text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT products_name_score_range CHECK (name_score BETWEEN 0 AND 100);

CREATE TABLE public.product_observations (
  gtin14 text NOT NULL,
  source text NOT NULL,
  found boolean NOT NULL,
  name text,
  brand text,
  category text,
  ncm text,
  photo_url text,
  url text,
  observed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_observations_pkey PRIMARY KEY (gtin14, source),
  CONSTRAINT product_observations_gtin14_is_14_digits CHECK (gtin14 ~ '^[0-9]{14}$'),
  CONSTRAINT product_observations_source_format CHECK (source ~ '^[a-z0-9.:-]+$')
);

ALTER TABLE public.product_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.product_observations FORCE ROW LEVEL SECURITY;

CREATE TABLE public.product_enrichment_queue (
  gtin14 text NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_enrichment_queue_pkey PRIMARY KEY (gtin14),
  CONSTRAINT product_enrichment_queue_gtin14_is_14_digits CHECK (gtin14 ~ '^[0-9]{14}$'),
  CONSTRAINT product_enrichment_queue_attempts_nonneg CHECK (attempts >= 0)
);

CREATE INDEX product_enrichment_queue_next_attempt_at_idx
  ON public.product_enrichment_queue (next_attempt_at);

ALTER TABLE public.product_enrichment_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE ONLY public.product_enrichment_queue FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.product_observations, public.product_enrichment_queue FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_observations, public.product_enrichment_queue TO service_role;

-- A catalog manager queues a GTIN for lookup; a product already well named is
-- not queued again. Returns whether a new request entered the queue.
CREATE FUNCTION public.request_product_enrichment(p_org_id text, p_gtin14 text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.can(p_org_id, 'canManageCatalog') THEN
    RAISE EXCEPTION 'not allowed to manage the catalog' USING ERRCODE = '42501';
  END IF;
  IF p_gtin14 IS NULL OR p_gtin14 !~ '^[0-9]{14}$' THEN
    RAISE EXCEPTION 'gtin14 must have 14 digits' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.products WHERE gtin14 = p_gtin14 AND name_score >= 75) THEN
    RETURN false;
  END IF;
  INSERT INTO public.product_enrichment_queue (gtin14) VALUES (p_gtin14)
  ON CONFLICT (gtin14) DO NOTHING;
  RETURN FOUND;
END
$$;

REVOKE EXECUTE ON FUNCTION public.request_product_enrichment(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_product_enrichment(text, text) TO authenticated, service_role;
