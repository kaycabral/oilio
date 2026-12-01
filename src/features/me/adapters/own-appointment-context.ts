import 'server-only'

import { DEFAULT_UNIT_TIMEZONE, type StoredUnit, UnitAgendaConfig } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import type { Database } from '@/shared/db/database.types'
import { must } from '@/shared/db/query'
import { Schema } from 'effect'

export type OwnAppointmentContext =
  Database['public']['Functions']['my_appointments']['Returns'][number]

export type OwnAppointmentUnit = Pick<StoredUnit, 'id' | 'slug' | 'name' | 'timezone' | 'agenda'>

const decodeAgenda = Schema.decodeUnknownSync(UnitAgendaConfig)

/** @remarks
 * The session customer's appointments with the public labels their pages
 * need (`my_appointments`): customers are not members, so RLS keeps the
 * org's units, catalog and team closed to them.
 */
export async function loadOwnAppointmentContexts(): Promise<Map<string, OwnAppointmentContext>> {
  const db = await sessionDb()
  return new Map(must(await db.rpc('my_appointments')).map((row) => [row.appointment_id, row]))
}

export async function loadOwnAppointmentContext(
  appointmentId: string,
): Promise<OwnAppointmentContext | null> {
  return (await loadOwnAppointmentContexts()).get(appointmentId) ?? null
}

export function ownAppointmentUnit(c: OwnAppointmentContext): OwnAppointmentUnit | null {
  if (c.unit_slug === null || c.unit_name === null || c.unit_agenda === null) return null
  return {
    id: c.unit_id,
    slug: c.unit_slug,
    name: c.unit_name,
    timezone: c.unit_timezone ?? DEFAULT_UNIT_TIMEZONE,
    agenda: decodeAgenda(c.unit_agenda),
  }
}
