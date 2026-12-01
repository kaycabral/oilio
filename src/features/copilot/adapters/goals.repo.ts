import { goalDocId, type Goal, type GoalType } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { goalFromRow } from '@/shared/db/mappers/goal'
import { must } from '@/shared/db/query'

export async function getGoalForPeriod(
  orgId: string,
  type: GoalType,
  unitId: string,
  period: string,
): Promise<Goal | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('goals')
      .select('*')
      .eq('org_id', orgId)
      .eq('id', goalDocId(type, unitId, period))
      .maybeSingle(),
  )
  return row ? goalFromRow(row) : null
}
