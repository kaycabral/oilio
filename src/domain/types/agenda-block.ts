import { z } from 'zod'

import { WEEKDAYS } from '../utils/business-hours'

const AgendaBlockBaseFields = {
  id: z.string(),
  orgId: z.string(),
  unitId: z.string(),
  memberOperationId: z.string().nullable(),
  reason: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
}

export const RecurringAgendaBlock = z.object({
  ...AgendaBlockBaseFields,
  kind: z.literal('recurring'),
  weekday: z.literal(WEEKDAYS),
  open: z.string(),
  close: z.string(),
  startAt: z.null(),
  endAt: z.null(),
})
export type RecurringAgendaBlock = z.infer<typeof RecurringAgendaBlock>

export const OneOffAgendaBlock = z.object({
  ...AgendaBlockBaseFields,
  kind: z.literal('one_off'),
  weekday: z.null(),
  open: z.null(),
  close: z.null(),
  startAt: z.string(),
  endAt: z.string(),
})
export type OneOffAgendaBlock = z.infer<typeof OneOffAgendaBlock>

export const AgendaBlock = z.union([RecurringAgendaBlock, OneOffAgendaBlock])
export type AgendaBlock = z.infer<typeof AgendaBlock>

export const AgendaBlockChanges = z
  .object({
    ...AgendaBlockBaseFields,
    kind: z.literal(['recurring', 'one_off']),
    weekday: z.literal(WEEKDAYS).nullable(),
    open: z.string().nullable(),
    close: z.string().nullable(),
    startAt: z.string().nullable(),
    endAt: z.string().nullable(),
  })
  .partial()
export type AgendaBlockChanges = z.infer<typeof AgendaBlockChanges>

export const AGENDA_BLOCK_KINDS = ['recurring', 'one_off'] as const
export const AgendaBlockKind = z.literal(AGENDA_BLOCK_KINDS)
export type AgendaBlockKind = z.infer<typeof AgendaBlockKind>
