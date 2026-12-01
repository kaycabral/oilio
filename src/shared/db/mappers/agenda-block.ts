import { AgendaBlock } from '@/domain/types/agenda-block'
import type { Tables, TablesInsert } from '@/shared/db/database.types'
import { iso, toJsonValue } from '@/shared/db/mappers/json'
import { jsonObject } from '@/shared/db/mappers/json-object'
import { Schema } from 'effect'

const decodeAgendaBlock = Schema.decodeUnknownSync(AgendaBlock)

export function agendaBlockFromRow(row: Tables<'agenda_blocks'>): AgendaBlock {
  const body = jsonObject(row.block)
  return decodeAgendaBlock({
    id: row.id,
    orgId: row.org_id,
    unitId: row.unit_id,
    memberOperationId: row.member_operation_id,
    kind: row.kind,
    reason: body['reason'],
    weekday: body['weekday'],
    open: body['open'],
    close: body['close'],
    startAt: body['startAt'],
    endAt: body['endAt'],
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  })
}

export function agendaBlockToRow(block: AgendaBlock): TablesInsert<'agenda_blocks'> {
  return {
    org_id: block.orgId,
    id: block.id,
    unit_id: block.unitId,
    kind: block.kind,
    member_operation_id: block.memberOperationId,
    block: toJsonValue({
      reason: block.reason,
      weekday: block.weekday,
      open: block.open,
      close: block.close,
      startAt: block.startAt,
      endAt: block.endAt,
    }),
    created_at: block.createdAt,
    updated_at: block.updatedAt,
  }
}
