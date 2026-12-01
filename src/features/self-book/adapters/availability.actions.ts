'use server'

import { groupAvailabilityByLocalTime, type AvailabilityRow } from '@/domain'
import { resolveScopeForSessionBySlug } from '@/features/booking/adapters/subscription-scope.repo'
import { z } from 'zod'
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
const Slug = z.string().min(1).max(SLUG_MAX_LENGTH)
const Uuid = z.uuid()

const LoadUnitAvailabilityInput = z.object({
  slug: Slug,
  unitSlug: Slug,
  serviceId: Uuid,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  memberOperationId: Uuid.nullable().optional(),
})

const decodeInput = (value: unknown) => LoadUnitAvailabilityInput.safeParse(value)

export async function loadUnitAvailability(raw: unknown): Promise<WizardAvailabilityResult> {
  const decoded = decodeInput(raw)
  if (!decoded.success) return { ok: false, error: 'Disponibilidade indisponível' }
  const input = decoded.data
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
