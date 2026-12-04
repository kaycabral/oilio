import type { Unit } from '@/domain'
import type { SlotInput } from '@/features/agenda/core/appointment-form'
import { enforceSlotGrid } from '@/features/booking/adapters/enforce-slot-grid'
import { enforceSubscriptionScope } from '@/features/booking/adapters/enforce-subscription-scope'
import 'server-only'
import { checkSlotConflicts } from './appointment-write-helpers'

export type AppointmentWriteValid = { ok: true }
export type AppointmentWriteInvalid = {
  ok: false
  error: string
  conflicts?: string[]
}
export type AppointmentWriteValidation = AppointmentWriteValid | AppointmentWriteInvalid

/** @remarks Plan rules gate only the customer's own booking; staff may book outside the plan and settle the charge at checkout. */
export async function validateAppointmentWrite(args: {
  orgId: string
  unit: Pick<Unit, 'id' | 'timezone' | 'agenda'>
  userId: string
  surface: 'self_book' | 'reception'
  parsed: SlotInput
  startAt: string
  endAt: string
  customerId: string
  serviceCategoryId?: string | null
  excludeAppointmentId?: string
  allowPast?: boolean
  excludeBlockId?: string
}): Promise<AppointmentWriteValidation> {
  const durationMinutes = Math.round(
    (new Date(args.endAt).getTime() - new Date(args.startAt).getTime()) / 60_000,
  )
  const grid = enforceSlotGrid({
    unit: args.unit,
    startAt: args.startAt,
    durationMinutes,
    surface: args.surface,
    orgId: args.orgId,
    userId: args.userId,
    allowPast: args.allowPast,
  })
  if (!grid.ok) return { ok: false, error: grid.error }

  const conflict = await checkSlotConflicts({
    orgId: args.orgId,
    org: { timezone: args.unit.timezone },
    parsed: args.parsed,
    startAt: args.startAt,
    endAt: args.endAt,
    excludeAppointmentId: args.excludeAppointmentId,
    excludeBlockId: args.excludeBlockId,
  })
  if (conflict) return { ok: false, error: conflict.error, conflicts: conflict.conflicts }

  if (args.surface === 'reception') return { ok: true }

  const scope = await enforceSubscriptionScope({
    orgId: args.orgId,
    orgTimezone: args.unit.timezone,
    customerId: args.customerId,
    unitId: args.parsed.unitId,
    startAt: args.startAt,
    serviceCategoryId: args.serviceCategoryId,
    excludeAppointmentId: args.excludeAppointmentId,
  })
  if (!scope.ok) return { ok: false, error: scope.error }

  return { ok: true }
}
