ALTER TABLE public.orders
  ADD COLUMN client_ref text,
  ADD COLUMN offline_sold_at timestamp with time zone,
  ADD CONSTRAINT orders_client_ref_shape CHECK (client_ref IS NULL OR char_length(client_ref) BETWEEN 8 AND 64);

CREATE UNIQUE INDEX orders_org_client_ref_key
  ON public.orders (org_id, client_ref)
  WHERE client_ref IS NOT NULL AND status <> 'cancelled';
