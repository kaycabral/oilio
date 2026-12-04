-- Live agenda: every write to appointments/agenda_blocks broadcasts a bare
-- "changed" signal on the private topic agenda:<unit_id>. The payload carries
-- no customer data; clients re-read through the Data API under RLS.
-- Broadcast failures never block the write (and local stacks run without the
-- realtime service, where realtime.send does not exist).

CREATE FUNCTION private.broadcast_agenda_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  units text[];
  u text;
BEGIN
  units := CASE TG_OP
    WHEN 'INSERT' THEN ARRAY[NEW.unit_id]
    WHEN 'DELETE' THEN ARRAY[OLD.unit_id]
    ELSE ARRAY(SELECT DISTINCT x FROM unnest(ARRAY[OLD.unit_id, NEW.unit_id]) x)
  END;
  FOREACH u IN ARRAY units LOOP
    BEGIN
      PERFORM realtime.send(
        jsonb_build_object('table', TG_TABLE_NAME),
        'changed',
        'agenda:' || u,
        true
      );
    EXCEPTION WHEN others THEN
      NULL;
    END;
  END LOOP;
  RETURN NULL;
END
$$;

REVOKE ALL ON FUNCTION private.broadcast_agenda_change() FROM PUBLIC;

CREATE TRIGGER appointments_broadcast_agenda
  AFTER INSERT OR UPDATE OR DELETE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION private.broadcast_agenda_change();

CREATE TRIGGER agenda_blocks_broadcast_agenda
  AFTER INSERT OR UPDATE OR DELETE ON public.agenda_blocks
  FOR EACH ROW EXECUTE FUNCTION private.broadcast_agenda_change();

-- Only members who can access the unit may join its agenda topic.
DO $$
BEGIN
  IF to_regclass('realtime.messages') IS NOT NULL THEN
    EXECUTE $policy$
      CREATE POLICY "agenda: unit members receive" ON realtime.messages
      FOR SELECT TO authenticated
      USING (
        realtime.messages.extension = 'broadcast'
        AND realtime.topic() LIKE 'agenda:%'
        AND EXISTS (
          SELECT 1 FROM public.units u
          WHERE u.id = substr(realtime.topic(), length('agenda:') + 1)
            AND private.is_member(u.org_id)
            AND private.can_access_unit(u.org_id, u.id)
        )
      )
    $policy$;
  END IF;
END
$$;
