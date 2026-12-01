import { isCatalogService, type MemberOperation, type StoredMemberOperation } from '@/domain'

import { getCatalogItemById } from '@/shared/db/catalog-item-read'
import { newId } from '@/shared/db/new-id'

import { getMemberOperationByUserId } from '@/shared/org/member-operation-read'

export async function validateServiceUnitIntersection(
  orgId: string,
  catalogServiceIds: string[],
  proUnitIds: string[],
): Promise<string | null> {
  if (catalogServiceIds.length === 0) return null
  const proUnitSet = new Set(proUnitIds)
  for (const sid of catalogServiceIds) {
    const item = await getCatalogItemById(orgId, sid)
    if (!item) return `Serviço ${sid} não encontrado`
    if (!isCatalogService(item)) return `Item ${sid} não é um serviço`
    const sharedUnit = (item.unitIds ?? []).some((u) => proUnitSet.has(u))
    if (!sharedUnit) {
      return `Serviço "${item.name}" não compartilha nenhuma unidade com o profissional.`
    }
  }
  return null
}

export type MemberOperatorRoleStep =
  | { readonly kind: 'none' }
  | { readonly kind: 'create'; readonly memberOperation: StoredMemberOperation }

/** @remarks
 * Whether a role change to professional needs a new member operation: only
 * when the person has none yet (readiness is derived on read).
 */
export async function resolveMemberOperatorRoleStep(args: {
  orgId: string
  targetUserId: string
  willBeMemberOperator: boolean
}): Promise<MemberOperatorRoleStep> {
  const { orgId, targetUserId, willBeMemberOperator } = args
  if (!willBeMemberOperator) return { kind: 'none' }

  const existingPro: MemberOperation | null = await getMemberOperationByUserId(orgId, targetUserId)
  if (existingPro) return { kind: 'none' }

  const now = new Date().toISOString()
  return {
    kind: 'create',
    memberOperation: {
      id: newId(),
      orgId,
      userId: targetUserId,
      defaultCommission: null,
      unitIds: [],
      catalogServiceIds: [],
      createdAt: now,
      updatedAt: now,
    },
  }
}
