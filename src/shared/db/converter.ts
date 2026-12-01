import 'server-only'

import type { z } from 'zod'

export function decodeAs<A>(schema: z.ZodType<A>, raw: unknown): A {
  return schema.parse(raw)
}
