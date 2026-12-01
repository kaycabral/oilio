import { z } from 'zod'

export const ExpenseCategory = z.object({
  id: z.string(),
  orgId: z.string(),
  name: z.string(),
  archived: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type ExpenseCategory = z.infer<typeof ExpenseCategory>

export const EXPENSE_CATEGORY_NAME_MIN = 2
export const EXPENSE_CATEGORY_NAME_MAX = 40
