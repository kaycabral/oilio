import { MemberServiceCommission } from '@/domain/types/member-operation'
import type { Tables } from '@/shared/db/database.types'

const decode = (value: unknown) => MemberServiceCommission.parse(value)

export function memberServiceCommissionFromRow(
  row: Pick<Tables<'member_service_commissions'>, 'service_id' | 'commission'>,
  userId: string,
): MemberServiceCommission {
  return decode({ userId, serviceId: row.service_id, commission: row.commission })
}
