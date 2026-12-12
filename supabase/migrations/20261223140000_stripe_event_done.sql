ALTER TABLE public.stripe_webhook_events ADD COLUMN done_at timestamp with time zone;
UPDATE public.stripe_webhook_events SET done_at = processed_at;
