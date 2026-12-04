'use server'

import { type AgendaBlock, fromOrgTime, hhmmToMinutes } from '@/domain'
import { parseQuickBlockForm } from '@/features/agenda/core/quick-block'
import { sessionDb } from '@/shared/db/client'
import { agendaBlockFromRow, agendaBlockToRow } from '@/shared/db/mappers/agenda-block'
import { newId } from '@/shared/db/new-id'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { getMemberOperationById } from '@/shared/org/member-operation-read'
import { canActOnOwnedResource, requireOrgCtx } from '@/shared/org/membership'
import { getUnitById } from '@/shared/org/unit-read'
import { revalidatePath } from 'next/cache'
import { checkSlotConflicts, memberIdOf } from './appointment-write-helpers'

export type QuickBlockResult = { ok: true } | { ok: false; error: string }

const NOT_YOURS = 'Você só pode bloquear a sua própria agenda'

function at(date: string, hhmm: string, timezone: string): string {
  const minutes = hhmmToMinutes(hhmm)
  return fromOrgTime({ date, hour: Math.floor(minutes / 60), minute: minutes % 60 }, timezone)
}

/** @remarks Blocks a professional's time straight from the agenda: the front desk for anyone, a professional for themselves. */
export async function createQuickBlock(formData: FormData): Promise<QuickBlockResult> {
  const r = await requireOrgCtx()
  if (!r.ok) return { ok: false, error: r.error }
  const parsed = parseQuickBlockForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const orgId = r.ctx.membership.orgId
  const [unit, memberOperation] = await Promise.all([
    getUnitById(orgId, parsed.unitId),
    getMemberOperationById(orgId, parsed.memberOperationId),
  ])
  if (!unit) return { ok: false, error: 'Unidade não encontrada' }
  if (!memberOperation) return { ok: false, error: 'Profissional não encontrado' }
  if (!canActOnOwnedResource(r.ctx.membership, memberOperation.userId)) {
    return { ok: false, error: NOT_YOURS }
  }

  const startAt = at(parsed.date, parsed.start, unit.timezone)
  const endAt = at(parsed.date, parsed.end, unit.timezone)
  const conflict = await checkSlotConflicts({
    orgId,
    org: { timezone: unit.timezone },
    parsed: {
      unitId: parsed.unitId,
      memberOperationId: parsed.memberOperationId,
      serviceId: '',
      date: parsed.date,
      startTime: parsed.start,
    },
    startAt,
    endAt,
  })
  if (conflict) return { ok: false, error: conflict.error }

  const now = new Date().toISOString()
  const block: AgendaBlock = {
    id: newId(),
    orgId,
    kind: 'one_off',
    unitId: parsed.unitId,
    memberOperationId: parsed.memberOperationId,
    reason: parsed.reason,
    weekday: null,
    open: null,
    close: null,
    startAt,
    endAt,
    createdAt: now,
    updatedAt: now,
  }
  try {
    const db = await sessionDb()
    must(
      await db.from('agenda_blocks').insert({
        ...agendaBlockToRow(block),
        member_id: await memberIdOf(orgId, parsed.memberOperationId),
      }),
    )
  } catch (error) {
    return { ok: false, error: messageForCategory(classifyError(error)) }
  }
  revalidatePath('/agenda')
  return { ok: true }
}

async function loadOwnOneOffBlock(
  blockId: string,
): Promise<{ orgId: string; block: AgendaBlock } | { error: string }> {
  const r = await requireOrgCtx()
  if (!r.ok) return { error: r.error }
  const orgId = r.ctx.membership.orgId
  const db = await sessionDb()
  const row = must(
    await db.from('agenda_blocks').select('*').eq('org_id', orgId).eq('id', blockId).maybeSingle(),
  )
  if (!row) return { error: 'Bloqueio não encontrado' }
  const block = agendaBlockFromRow(row)
  if (block.kind !== 'one_off' || block.memberOperationId === null) {
    return { error: 'Este bloqueio é gerenciado na equipe' }
  }
  const memberOperation = await getMemberOperationById(orgId, block.memberOperationId)
  if (!memberOperation || !canActOnOwnedResource(r.ctx.membership, memberOperation.userId)) {
    return { error: NOT_YOURS }
  }
  return { orgId, block }
}

/** @remarks Removes a one-off block of a single professional, under the same rule as creating it. */
export async function removeQuickBlock(blockId: string): Promise<QuickBlockResult> {
  const loaded = await loadOwnOneOffBlock(blockId)
  if ('error' in loaded) return { ok: false, error: loaded.error }
  try {
    const db = await sessionDb()
    must(await db.from('agenda_blocks').delete().eq('org_id', loaded.orgId).eq('id', blockId))
  } catch (error) {
    return { ok: false, error: messageForCategory(classifyError(error)) }
  }
  revalidatePath('/agenda')
  return { ok: true }
}
