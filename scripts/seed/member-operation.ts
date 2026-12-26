// Seed a member operation with the rows the production invite-accept leaves
// behind (`accept_invite`): the global user identity, the membership, the
// member-operation row (with its unit/service links and tax identity) and the
// user's `currentOrgId`.
//
// Operational readiness is DERIVED on read (mobile present ∧ ≥1 unit ∧ ≥1
// service), so an "incomplete" operator (no mobile on its User) is simply one
// whose derived status is not-ready.

import type { CommissionRule, StoredMemberOperation, TaxIdentity } from '@/domain'
import { toJsonOrNull } from '@/shared/db/mappers/json'
import {
  memberOperationServiceRows,
  memberOperationToRow,
  memberOperationUnitRows,
} from '@/shared/db/mappers/member-operation'
import { membershipToRow } from '@/shared/db/mappers/membership'
import { must } from '@/shared/db/query'
import { buildMembership, buildUser } from '@/shared/fixtures/domain-builders'
import { patchUserOrg, putUser, seedDb } from './db'
import { newId } from './ids'

export interface SeedMemberOperationInput {
  orgId: string
  // A fixed member-operation id so re-runs reproduce the same row (and callers
  // can reference the operator deterministically, e.g. in appointments). Omit to
  // mint a random one (production-like).
  memberOperationId?: string
  userId: string
  displayName: string
  // A complete operator has a real mobile; omit (null) to seed the
  // "incomplete" operator whose derived operational status is not-ready.
  mobile: string | null
  unitIds: string[]
  catalogServiceIds: string[]
  defaultCommission?: CommissionRule | null
  taxIdentity?: TaxIdentity | null
  invitedBy: string
  now: string
}

// Returns the new member-operation id.
export async function seedMemberOperation(input: SeedMemberOperationInput): Promise<string> {
  await putUser(
    buildUser(input.userId, input.now, {
      displayName: input.displayName,
      completionCompleted: input.mobile !== null,
      mobile: input.mobile,
      currentOrgId: input.orgId,
    }),
  )

  const memberOperationId = input.memberOperationId ?? newId()
  const membership = buildMembership(input.orgId, input.userId, input.now, {
    accessKind: 'member_operator',
    invitedBy: input.invitedBy,
  })
  const memberOperation: StoredMemberOperation = {
    id: memberOperationId,
    orgId: input.orgId,
    userId: input.userId,
    defaultCommission: input.defaultCommission ?? null,
    unitIds: input.unitIds,
    catalogServiceIds: input.catalogServiceIds,
    createdAt: input.now,
    updatedAt: input.now,
  }

  const db = seedDb()
  must(await db.from('memberships').insert(membershipToRow(membership)))
  must(
    await db.from('member_operations').insert({
      ...memberOperationToRow(memberOperation),
      tax_identity: toJsonOrNull(input.taxIdentity ?? null),
    }),
  )
  const units = memberOperationUnitRows(memberOperation)
  if (units.length > 0) must(await db.from('member_operation_units').insert(units))
  const services = memberOperationServiceRows(memberOperation)
  if (services.length > 0) must(await db.from('member_operation_services').insert(services))
  await patchUserOrg(input.userId, input.orgId, input.now)

  return memberOperationId
}
