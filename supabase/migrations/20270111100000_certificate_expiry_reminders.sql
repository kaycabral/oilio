-- A1 certificate expiry reminders: once a day, every unit whose NFC-e
-- certificate expires in 30, 7 or 1 day(s) (counted in the unit's timezone)
-- gets an in-app `certificate_expiring` notification for whoever manages it.
-- The event key carries the threshold and the certificate's expiry, so each
-- reminder is created once per certificate; a day the job misses is caught by
-- the next run (the smallest threshold already reached wins), and a renewed
-- certificate starts over.

ALTER TABLE public.notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type = ANY (ARRAY[
  'birthday', 'subscription_expiring_tomorrow', 'subscription_expired',
  'subscription_overdue_followup', 'order_stale', 'cash_register_open', 'new_customer',
  'payment_failure', 'certificate_expiring']));

CREATE FUNCTION private.generate_certificate_expiry_notifications(p_now timestamptz DEFAULT now())
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_created integer;
BEGIN
  WITH due AS (
    SELECT s.org_id, s.unit_id, s.certificate_not_after,
      (s.certificate_not_after AT TIME ZONE u.timezone)::date
        - (p_now AT TIME ZONE u.timezone)::date AS days_left
    FROM public.unit_nfce_settings s
    JOIN public.units u ON u.org_id = s.org_id AND u.id = s.unit_id
    WHERE s.certificate_not_after IS NOT NULL AND s.certificate_not_after > p_now
  ), reminders AS (
    SELECT due.*, CASE WHEN days_left <= 1 THEN 1 WHEN days_left <= 7 THEN 7 ELSE 30 END AS threshold
    FROM due
    WHERE days_left BETWEEN 1 AND 30
  ), inserted AS (
    INSERT INTO public.notifications
      (org_id, id, unit_id, type, source, event_key, payload, valid_until, created_at, updated_at)
    SELECT r.org_id, gen_random_uuid()::text, r.unit_id, 'certificate_expiring', 'cron',
      format('certificate_expiring-%s-%s-unit-%s', r.threshold,
        floor(extract(epoch FROM r.certificate_not_after))::bigint, r.unit_id),
      jsonb_build_object('threshold', r.threshold, 'daysLeft', r.days_left,
        'notAfter', r.certificate_not_after),
      r.certificate_not_after, p_now, p_now
    FROM reminders r
    ON CONFLICT (org_id, event_key, type, unit_id) DO NOTHING
    RETURNING 1
  )
  SELECT count(*)::integer INTO v_created FROM inserted;
  RETURN v_created;
END
$$;

REVOKE ALL ON FUNCTION private.generate_certificate_expiry_notifications(timestamptz) FROM PUBLIC;

SELECT cron.schedule('certificate-expiry-reminders', '0 11 * * *',
  $$ SELECT private.generate_certificate_expiry_notifications() $$);
