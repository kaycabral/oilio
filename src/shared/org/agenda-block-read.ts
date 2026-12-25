import type { AgendaBlock } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { agendaBlockFromRow } from '@/shared/db/mappers/agenda-block'
import { readAllPages } from '@/shared/db/query'

/** @remarks
 * Agenda blocks of a unit. `memberOperationId` narrows to the blocks of that
 * professional plus the unit-wide ones (no professional).
 */
export async function listAgendaBlocksForUnit(
  orgId: string,
  unitId: string,
  memberOperationId = '',
): Promise<AgendaBlock[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) => {
    let query = db.from('agenda_blocks').select('*').eq('org_id', orgId).eq('unit_id', unitId)
    if (memberOperationId !== '') {
      query = query.or(`member_operation_id.is.null,member_operation_id.eq.${memberOperationId}`)
    }
    return query.order('id').range(from, to)
  })
  return rows.map(agendaBlockFromRow)
}

export async function listAgendaBlocksByMemberOperationId(
  orgId: string,
  memberOperationId: string,
): Promise<AgendaBlock[]> {
  const db = await sessionDb()
  const rows = await readAllPages((from, to) =>
    db
      .from('agenda_blocks')
      .select('*')
      .eq('org_id', orgId)
      .eq('member_operation_id', memberOperationId)
      .order('id')
      .range(from, to),
  )
  return rows.map(agendaBlockFromRow)
}
