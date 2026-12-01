import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import 'server-only'

export type ResolvedAppointmentUserIds = {
  customerUserId: string
  memberOperatorUserId: string | null
  memberId: string
}

type Resolution = { ok: true; ids: ResolvedAppointmentUserIds } | { ok: false; error: string }

export async function resolveAppointmentUserIds(
  orgId: string,
  customerId: string,
  memberOperationId: string,
): Promise<Resolution> {
  const db = await sessionDb()
  const [customerRow, memberOperationRow] = await Promise.all([
    db
      .from('customers')
      .select('user_id')
      .eq('org_id', orgId)
      .eq('id', customerId)
      .maybeSingle()
      .then(must),
    db
      .from('member_operations')
      .select('user_id, member_id')
      .eq('org_id', orgId)
      .eq('id', memberOperationId)
      .maybeSingle()
      .then(must),
  ])

  if (!customerRow) return { ok: false, error: 'Cliente não encontrado' }
  if (!memberOperationRow) return { ok: false, error: 'Profissional não encontrado' }

  return {
    ok: true,
    ids: {
      customerUserId: customerRow.user_id,
      memberOperatorUserId: memberOperationRow.user_id,
      memberId: memberOperationRow.member_id,
    },
  }
}
