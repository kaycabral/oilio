-- Quotes are open sales sent to the customer (#226): every sale gets a short
-- per-org number, the time it was last sent, and an unguessable token that
-- opens a read-only public page of it.

CREATE TABLE private.order_number_counters (
  org_id text PRIMARY KEY REFERENCES public.orgs (org_id) ON DELETE CASCADE,
  last_number integer NOT NULL CHECK (last_number >= 0)
);

ALTER TABLE public.orders
  ADD COLUMN number integer,
  ADD COLUMN sent_at timestamp with time zone,
  ADD COLUMN share_token text,
  ADD CONSTRAINT orders_share_token_shape CHECK (share_token IS NULL OR share_token ~ '^[A-Za-z0-9_-]{22,}$');

WITH numbered AS (
  SELECT org_id, id, row_number() OVER (PARTITION BY org_id ORDER BY created_at, id) AS n
  FROM public.orders
)
UPDATE public.orders o SET number = numbered.n
FROM numbered
WHERE o.org_id = numbered.org_id AND o.id = numbered.id;

INSERT INTO private.order_number_counters (org_id, last_number)
SELECT org_id, max(number) FROM public.orders GROUP BY org_id;

CREATE FUNCTION private.assign_order_number()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO private.order_number_counters AS c (org_id, last_number)
  VALUES (NEW.org_id, 1)
  ON CONFLICT (org_id) DO UPDATE SET last_number = c.last_number + 1
  RETURNING c.last_number INTO NEW.number;
  RETURN NEW;
END
$$;

CREATE TRIGGER orders_assign_number
BEFORE INSERT ON public.orders
FOR EACH ROW EXECUTE FUNCTION private.assign_order_number();

ALTER TABLE public.orders
  ALTER COLUMN number SET DEFAULT 0,
  ALTER COLUMN number SET NOT NULL,
  ADD CONSTRAINT orders_org_number_key UNIQUE (org_id, number),
  ADD CONSTRAINT orders_number_positive CHECK (number > 0);

COMMENT ON COLUMN public.orders.number IS
  'Per-org sale number, assigned on insert by orders_assign_number (the default only satisfies NOT NULL until then).';

CREATE UNIQUE INDEX orders_share_token_key ON public.orders (share_token) WHERE share_token IS NOT NULL;

-- The public quote page: only what the customer needs to read the quote
-- (store, number, lines, totals). No customer data, no costs, no members.
CREATE FUNCTION public.public_order_quote(p_token text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'storeName', g.name,
    'unitName', u.name,
    'city', u.address ->> 'city',
    'state', u.address ->> 'state',
    'number', o.number,
    'status', o.status,
    'createdAt', o.created_at,
    'sentAt', o.sent_at,
    'items', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', i.item ->> 'name',
        'quantity', (i.item ->> 'quantity')::numeric,
        'measureUnit', coalesce(i.item ->> 'measureUnit', 'un'),
        'unitPriceCents', (i.item ->> 'unitPriceCents')::bigint
      ) ORDER BY i.ord)
      FROM jsonb_array_elements(o.items) WITH ORDINALITY AS i(item, ord)
      WHERE private.order_item_is_sale(i.item)
    ), '[]'::jsonb),
    'discountCents', o.discount_cents,
    'discountPercent', o.discount_percent
  )
  FROM public.orders o
  JOIN public.orgs g ON g.org_id = o.org_id
  JOIN public.units u ON u.org_id = o.org_id AND u.id = o.unit_id
  WHERE p_token ~ '^[A-Za-z0-9_-]{22,}$'
    AND o.share_token = p_token
    AND o.status <> 'cancelled'
$$;

REVOKE EXECUTE ON FUNCTION public.public_order_quote(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_order_quote(text) TO anon, authenticated;
REVOKE EXECUTE ON FUNCTION private.assign_order_number() FROM PUBLIC, anon, authenticated;
