CREATE UNIQUE INDEX orders_one_open_per_appointment
  ON public.orders (org_id, appointment_id)
  WHERE appointment_id IS NOT NULL AND status = 'open';

CREATE UNIQUE INDEX charges_one_per_period
  ON public.charges (org_id, subscription_id, period_start_at);
