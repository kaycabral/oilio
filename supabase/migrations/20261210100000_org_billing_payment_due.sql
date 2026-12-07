-- Since when the org owes a payment. The Stripe webhook sets it when a charge
-- fails and clears it when the subscription is paid again; the app derives the
-- grace phases (notice, warning, restricted) from it.
ALTER TABLE public.org_billing ADD COLUMN payment_due_since timestamptz;
