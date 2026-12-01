import { NonEmptyString } from '@/domain/value-objects'
import { z } from 'zod'

const PositiveIntCents = z.number().int().min(1)

export const FIXED_COST_CATEGORIES = [
  'expense_commercial',
  'expense_admin',
  'expense_financial',
] as const
export const FixedCostCategory = z.literal(FIXED_COST_CATEGORIES)
export type FixedCostCategory = z.infer<typeof FixedCostCategory>

const FIXED_COST_CATEGORY_SET = new Set<string>(FIXED_COST_CATEGORIES)

export function isFixedCostCategory(value: string): value is FixedCostCategory {
  return FIXED_COST_CATEGORY_SET.has(value)
}

export const FIXED_COST_DEFAULT_CATEGORY: FixedCostCategory = 'expense_admin'

export const FixedCost = z.object({
  id: z.string(),
  orgId: z.string(),
  unitId: z.string(),
  seriesId: z.string(),
  name: NonEmptyString,
  category: FixedCostCategory,
  amountCents: PositiveIntCents,
  effectiveFrom: z.string(),
  effectiveTo: z.string().nullable(),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type FixedCost = z.infer<typeof FixedCost>

export const FixedCostOverride = z.object({
  id: z.string(),
  orgId: z.string(),
  unitId: z.string(),
  seriesId: z.string(),
  month: z.string(),
  amountCents: PositiveIntCents,
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type FixedCostOverride = z.infer<typeof FixedCostOverride>

export const FIXED_COST_NAME_MIN = 2
export const FIXED_COST_NAME_MAX = 60
