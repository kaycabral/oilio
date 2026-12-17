import { z } from 'zod'

import { OperationalStatus } from './enums'
import { TaxIdentity } from './tax'

export const CommissionRule = z.object({
  kind: z.literal(['percentage', 'fixed']),
  value: z.number(),
})
export type CommissionRule = z.infer<typeof CommissionRule>

export const MemberServiceCommission = z.object({
  userId: z.string(),
  serviceId: z.string(),
  commission: CommissionRule,
})
export type MemberServiceCommission = z.infer<typeof MemberServiceCommission>

export const MemberOperation = z.object({
  id: z.string(),
  orgId: z.string(),
  userId: z.string(),
  name: z.string(),
  mobile: z.string(),
  email: z.string().nullable(),
  taxIdentity: TaxIdentity.nullable(),
  operationalStatus: OperationalStatus,
  defaultCommission: CommissionRule.nullable(),
  unitIds: z.array(z.string()),
  catalogServiceIds: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type MemberOperation = z.infer<typeof MemberOperation>

export const StoredMemberOperation = MemberOperation.omit({
  name: true,
  mobile: true,
  email: true,
  taxIdentity: true,
  operationalStatus: true,
})
export type StoredMemberOperation = z.infer<typeof StoredMemberOperation>

export const MemberOperationPii = MemberOperation.pick({ taxIdentity: true })
export type MemberOperationPii = z.infer<typeof MemberOperationPii>

export function memberOperationsForService(
  memberOperations: MemberOperation[],
  serviceId: string,
  unitId: string,
): MemberOperation[] {
  return memberOperations.filter(
    (p) => p.catalogServiceIds.includes(serviceId) && p.unitIds.includes(unitId),
  )
}
