-- A notification is created once per event: (org, unit, type, event_key) is
-- unique, so two overlapping cron runs can no longer both insert it (#216).
-- Duplicates already stored collapse into one, keeping the row someone already
-- acted on (dispatched, read or snoozed), else the first created.

DELETE FROM public.notifications n
USING (
  SELECT org_id, id, row_number() OVER (
    PARTITION BY org_id, unit_id, type, event_key
    ORDER BY (dispatched_at IS NULL), (read_at IS NULL), (snoozed_until IS NULL), created_at, id
  ) AS rank
  FROM public.notifications
) ranked
WHERE n.org_id = ranked.org_id AND n.id = ranked.id AND ranked.rank > 1;

DROP INDEX public.notifications_org_id_event_key_idx;
CREATE UNIQUE INDEX notifications_event_unique
  ON public.notifications (org_id, event_key, type, unit_id);
