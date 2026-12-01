import { z } from 'zod'

import { CommissionRule } from './member-operation'

export const ServiceUnitOverride = z.object({
  priceCents: z.number().optional(),
  durationMinutes: z.number().optional(),
  commission: CommissionRule.nullable().optional(),
})
export type ServiceUnitOverride = z.infer<typeof ServiceUnitOverride>

export const SERVICE_PRICE_VISIBILITIES = ['visible', 'on_request'] as const
export const ServicePriceVisibility = z.literal(SERVICE_PRICE_VISIBILITIES)
export type ServicePriceVisibility = z.infer<typeof ServicePriceVisibility>

export function normalizeServicePublicVisible(value: unknown): boolean {
  return value === true
}

export function normalizeServicePriceVisibility(value: unknown): ServicePriceVisibility {
  return value === 'on_request' ? 'on_request' : 'visible'
}
