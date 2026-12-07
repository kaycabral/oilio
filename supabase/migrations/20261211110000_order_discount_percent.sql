ALTER TABLE public.orders
  ADD COLUMN discount_percent numeric(5, 2),
  ADD CONSTRAINT orders_discount_percent_range CHECK (
    discount_percent IS NULL OR (discount_percent > 0 AND discount_percent <= 100)
  );

COMMENT ON COLUMN public.orders.discount_percent IS
  'Percentage the seller typed; discount_cents holds its value on the current subtotal. NULL means a fixed amount.';
