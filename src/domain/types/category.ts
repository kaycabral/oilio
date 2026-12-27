import { z } from 'zod'

export const Category = z.object({
  id: z.string(),
  orgId: z.string(),
  name: z.string(),
  icon: z.string().nullable(),
  color: z.string().nullable(),
  active: z.boolean(),
  unitIds: z.array(z.string()),
  archivedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type Category = z.infer<typeof Category>

export const CATEGORY_NAME_MIN = 2
export const CATEGORY_NAME_MAX = 40
