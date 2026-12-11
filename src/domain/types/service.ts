import { z } from 'zod'

export const SERVICE_PRICE_VISIBILITIES = ['visible', 'on_request'] as const
export const ServicePriceVisibility = z.literal(SERVICE_PRICE_VISIBILITIES)
export type ServicePriceVisibility = z.infer<typeof ServicePriceVisibility>

export function normalizeServicePublicVisible(value: unknown): boolean {
  return value === true
}

export function normalizeServicePriceVisibility(value: unknown): ServicePriceVisibility {
  return value === 'on_request' ? 'on_request' : 'visible'
}
