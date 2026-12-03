'use server'

import {
  type AgendaBlock,
  type AgendaBlockKind,
  type Weekday,
  AGENDA_BLOCK_KINDS,
  WEEKDAYS,
  fromOrgTime,
  validateHoursRange,
} from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { agendaBlockToRow } from '@/shared/db/mappers/agenda-block'
import { newId } from '@/shared/db/new-id'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formString } from '@/shared/form-data'
import { requireCan } from '@/shared/org/membership'
import { getUnitById } from '@/shared/org/unit-read'
import { revalidatePath } from 'next/cache'

export type BlockMutationResult = { ok: true } | { ok: false; error: string }

function isWeekday(v: string): v is Weekday {
  return (WEEKDAYS as readonly string[]).includes(v)
}

function isAgendaBlockKind(v: string): v is AgendaBlockKind {
  return (AGENDA_BLOCK_KINDS as readonly string[]).includes(v)
}

type DistributiveOmit<T, K extends keyof T> = T extends unknown ? Omit<T, K> : never
type ParsedBlock = DistributiveOmit<AgendaBlock, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>

function parseBlockForm(formData: FormData, orgTimezone: string): ParsedBlock | string {
  const kindRaw = formString(formData, 'kind')
  if (!isAgendaBlockKind(kindRaw)) return 'Tipo inválido'
  const unitId = formString(formData, 'unitId').trim()
  if (!unitId) return 'Unidade é obrigatória'
  const memberOperationIdRaw = formString(formData, 'memberOperationId').trim()
  const memberOperationId = memberOperationIdRaw.length > 0 ? memberOperationIdRaw : null
  const reason = formString(formData, 'reason').trim()
  if (reason.length < 2) return 'Motivo é obrigatório'

  if (kindRaw === 'recurring') {
    const weekdayRaw = formString(formData, 'weekday')
    if (!isWeekday(weekdayRaw)) return 'Dia da semana inválido'
    const open = formString(formData, 'open')
    const close = formString(formData, 'close')
    const err = validateHoursRange({ open, close })
    if (err) return err
    return {
      kind: 'recurring',
      unitId,
      memberOperationId,
      reason,
      weekday: weekdayRaw,
      open,
      close,
      startAt: null,
      endAt: null,
    }
  }

  const date = formString(formData, 'date')
  const start = formString(formData, 'start')
  const end = formString(formData, 'end')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Data inválida'
  const rangeErr = validateHoursRange({ open: start, close: end })
  if (rangeErr) return rangeErr
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  if (sh === undefined || sm === undefined || eh === undefined || em === undefined) {
    return 'Horário inválido'
  }
  return {
    kind: 'one_off',
    unitId,
    memberOperationId,
    reason,
    weekday: null,
    open: null,
    close: null,
    startAt: fromOrgTime({ date, hour: sh, minute: sm }, orgTimezone),
    endAt: fromOrgTime({ date, hour: eh, minute: em }, orgTimezone),
  }
}

async function blockMemberId(
  orgId: string,
  memberOperationId: string | null,
): Promise<string | null> {
  if (memberOperationId === null) return null
  const db = await sessionDb()
  const row = must(
    await db
      .from('member_operations')
      .select('member_id')
      .eq('org_id', orgId)
      .eq('id', memberOperationId)
      .maybeSingle(),
  )
  return row?.member_id ?? null
}

function failure(error: unknown): BlockMutationResult {
  return { ok: false, error: messageForCategory(classifyError(error)) }
}

export async function createBlock(formData: FormData): Promise<BlockMutationResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const unitId = formString(formData, 'unitId').trim()
  const unit = unitId ? await getUnitById(r.ctx.membership.orgId, unitId) : null
  if (!unit) return { ok: false, error: 'Unidade é obrigatória' }
  const parsed = parseBlockForm(formData, unit.timezone)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const blockId = newId()
  const now = new Date().toISOString()
  const block: AgendaBlock = {
    ...parsed,
    id: blockId,
    orgId: r.ctx.membership.orgId,
    createdAt: now,
    updatedAt: now,
  }
  const db = await sessionDb()
  const { error } = await db.from('agenda_blocks').insert({
    ...agendaBlockToRow(block),
    member_id: await blockMemberId(block.orgId, block.memberOperationId),
  })
  if (error) return failure(error)
  revalidatePath('/agenda')
  return { ok: true }
}

export async function updateBlock(
  blockId: string,
  formData: FormData,
): Promise<BlockMutationResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const unitId = formString(formData, 'unitId').trim()
  const unit = unitId ? await getUnitById(r.ctx.membership.orgId, unitId) : null
  if (!unit) return { ok: false, error: 'Unidade é obrigatória' }
  const parsed = parseBlockForm(formData, unit.timezone)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const orgId = r.ctx.membership.orgId
  const db = await sessionDb()
  const { data, error } = await db
    .from('agenda_blocks')
    .update({
      unit_id: parsed.unitId,
      kind: parsed.kind,
      member_operation_id: parsed.memberOperationId,
      member_id: await blockMemberId(orgId, parsed.memberOperationId),
      block: agendaBlockToRow({
        ...parsed,
        id: blockId,
        orgId,
        createdAt: '',
        updatedAt: '',
      }).block,
      updated_at: new Date().toISOString(),
    })
    .eq('org_id', orgId)
    .eq('id', blockId)
    .select('id')
  if (error) return failure(error)
  if (data.length === 0) return { ok: false, error: 'Bloqueio não encontrado' }

  revalidatePath('/agenda')
  return { ok: true }
}

export async function deleteBlock(blockId: string): Promise<BlockMutationResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  const db = await sessionDb()
  const { error } = await db
    .from('agenda_blocks')
    .delete()
    .eq('org_id', r.ctx.membership.orgId)
    .eq('id', blockId)
  if (error) return failure(error)
  revalidatePath('/agenda')
  return { ok: true }
}
