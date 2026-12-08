import 'server-only'

import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { z } from 'zod'

const Applied = z.object({
  applied: z.object({ created: z.number(), filled: z.number(), linked: z.number() }),
})

export type ImportSourceKey = 'cashbarber'

const SourceKey = z.literal('cashbarber')

export type AppliedImport = {
  id: string
  source: ImportSourceKey
  entity: 'customers' | 'catalog'
  appliedAt: string
  created: number
  filled: number
  linked: number
}

export async function listAppliedImports(orgId: string): Promise<AppliedImport[]> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('data_imports')
      .select('id, source, entity, applied_at, summary')
      .eq('org_id', orgId)
      .eq('status', 'applied')
      .order('applied_at', { ascending: false })
      .limit(5),
  )
  return rows.flatMap((row) => {
    const parsed = Applied.safeParse(row.summary)
    const source = SourceKey.safeParse(row.source)
    if (!parsed.success || !source.success || !row.applied_at) return []
    return [
      {
        id: row.id,
        source: source.data,
        entity: row.entity === 'catalog' ? ('catalog' as const) : ('customers' as const),
        appliedAt: row.applied_at,
        ...parsed.data.applied,
      },
    ]
  })
}
