'use server'

import { groupAvailabilityByLocalTime, type AvailabilityRow } from '@/domain'
import { resolveScopeForSessionBySlug } from '@/features/booking/adapters/subscription-scope.repo'
import { Schema } from 'effect'
import { getPublicAvailability } from './availability'

export type WizardAvailabilityResult =
  | {
      ok: true
      date: string
      rows: AvailabilityRow[]
      memberOperations: Array<{ id: string; name: string }>
    }
  | { ok: false; error: string }

const SLUG_MAX_LENGTH = 100
const Slug = Schema.String.pipe(
  Schema.check(Schema.isMinLength(1), Schema.isMaxLength(SLUG_MAX_LENGTH)),
)
const Uuid = Schema.String.pipe(Schema.check(Schema.isUUID()))

const LoadUnitAvailabilityInput = Schema.Struct({
  slug: Slug,
  unitSlug: Slug,
  serviceId: Uuid,
  date: Schema.String.pipe(Schema.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/))),
  memberOperationId: Schema.optional(Schema.NullOr(Uuid)),
})

const decodeInput = Schema.decodeUnknownOption(LoadUnitAvailabilityInput)

export async function loadUnitAvailability(raw: unknown): Promise<WizardAvailabilityResult> {
  const decoded = decodeInput(raw)
  if (decoded._tag === 'None') return { ok: false, error: 'Disponibilidade indisponível' }
  const input = decoded.value
  const scope = await resolveScopeForSessionBySlug(input.slug)
  const bundle = await getPublicAvailability(input.slug, input.unitSlug, {
    serviceId: input.serviceId,
    date: input.date,
    memberOperationId: input.memberOperationId ?? null,
    timeScope: scope?.allowedTimeScope ?? null,
  })
  if (!bundle) return { ok: false, error: 'Disponibilidade indisponível' }
  return {
    ok: true,
    date: bundle.date,
    rows: groupAvailabilityByLocalTime(bundle.slots, bundle.unit.timezone),
    memberOperations: bundle.memberOperations,
  }
}
