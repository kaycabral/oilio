import { z } from 'zod'

export const GoalType = z.literal('profit')
export type GoalType = z.infer<typeof GoalType>

export const Goal = z.object({
  id: z.string(),
  orgId: z.string(),
  unitId: z.string(),
  period: z.string(),
  type: GoalType,
  targetCents: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type Goal = z.infer<typeof Goal>

export const GOAL_TARGET_MIN_CENTS = 1

export const GOAL_PERIOD_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

export function isValidGoalPeriod(period: string): boolean {
  return GOAL_PERIOD_PATTERN.test(period)
}

export function goalDocId(type: GoalType, unitId: string, period: string): string {
  return `${type}__${unitId}__${period}`
}
