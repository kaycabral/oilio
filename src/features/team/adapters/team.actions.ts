'use server'

import {
  canInviteMembers,
  defaultPermissionsForRole,
  INVITE_TTL_MS,
  type Membership,
  membershipDocId,
  type Role,
  ROLES,
  type StoredInvite,
} from '@/domain'
import { generateInviteToken } from '@/features/invites/adapters/invite-token'
import {
  resolveMemberOperatorRoleStep,
  validateServiceUnitIntersection,
} from '@/features/team/adapters/member-write-helpers'
import {
  deleteMemberOperationRow,
  insertInvite,
  insertMemberOperation,
  patchMembership,
  setMemberUnits,
  updateMemberOperationRow,
} from '@/features/team/adapters/member-writes'
import { offboardMemberInOrg, type OffboardWarning } from '@/features/team/adapters/offboard-member'
import { assertTeamSeatQuota } from '@/features/team/adapters/team-quota'
import { buildMemberInviteWhatsapp } from '@/features/team/core/member-invite'
import { parseMemberOperationForm } from '@/features/team/core/member-operation-form'
import { getSessionUser } from '@/shared/auth/session'
import { isForeignKeyViolation } from '@/shared/db/errors'
import { newId } from '@/shared/db/new-id'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formString } from '@/shared/form-data'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { canDeleteMemberOperation } from '@/shared/org/delete-guard'
import {
  getMemberOperationByUserId,
  writeMemberOperationPii,
} from '@/shared/org/member-operation-read'
import {
  assertCanManage,
  getActiveOrgContext,
  getMembership,
  requireManagerCtx,
  requireOwnerCtx,
} from '@/shared/org/membership'
import { getOrg } from '@/shared/org/org'
import { emitMemberFunnelEvent } from '@/shared/product/member-funnel-events'
import { resolveBaseUrl } from '@/shared/site-url'
import { normalizeBrazilMobile } from '@cbrl/br/phone'
import { revalidatePath } from 'next/cache'

type Failure = { ok: false; error: string }

async function attempt(write: () => Promise<unknown>): Promise<Failure | null> {
  try {
    await write()
    return null
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}

export type CreateInviteResult =
  { ok: true; inviteLink: string; whatsappHref: string } | { ok: false; error: string }

function isRole(v: string): v is Role {
  return (ROLES as readonly string[]).includes(v)
}

export async function createInvite(formData: FormData): Promise<CreateInviteResult> {
  const session = await getSessionUser()
  if (!session) return { ok: false, error: 'Not signed in' }

  const ctx = await getActiveOrgContext(session.uid)
  if (!ctx) return { ok: false, error: 'No active org' }

  if (!canInviteMembers(ctx.membership.role)) {
    return { ok: false, error: 'Only owners and managers can invite' }
  }
  assertCanManage(ctx.membership)

  const quotaError = await assertTeamSeatQuota(ctx.membership.orgId)
  if (quotaError) return { ok: false, error: quotaError }

  const rawPhone = formString(formData, 'mobile')
  const role = formString(formData, 'role')
  const inviteeName = formString(formData, 'name').trim().replace(/\s+/g, ' ')
  if (inviteeName.length < 2) return { ok: false, error: 'Informe o nome do convidado' }
  if (inviteeName.length > 120) return { ok: false, error: 'Nome muito longo' }

  const mobile = normalizeBrazilMobile(rawPhone)
  if (!mobile) return { ok: false, error: 'Celular inválido' }
  if (!isRole(role)) return { ok: false, error: 'Invalid role' }
  if (role === 'owner') return { ok: false, error: 'Cannot invite as owner' }

  const now = Date.now()
  const { raw, hash } = generateInviteToken()

  const inviteId = newId()
  const stored: StoredInvite = {
    id: inviteId,
    orgId: ctx.membership.orgId,
    role,
    tokenHash: hash,
    expiresAt: new Date(now + INVITE_TTL_MS).toISOString(),
    status: 'pending',
    invitedBy: session.uid,
    acceptedByUid: null,
    acceptedAt: null,
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
  }
  const base = await resolveBaseUrl()
  const { activeUnitId } = await resolveActiveUnit(ctx.membership)

  const failed = await attempt(() => insertInvite(stored, mobile, inviteeName, activeUnitId))
  if (failed) return failed

  const inviteLink = `${base}/invites/${ctx.membership.orgId}/${stored.id}?token=${raw}`

  const org = await getOrg(ctx.membership.orgId)
  const wa = buildMemberInviteWhatsapp({
    rawPhone: rawPhone,
    orgName: org?.name ?? 'Estabelecimento',
    inviteLink,
  })
  if (!wa.ok) return { ok: false, error: wa.error }

  await emitMemberFunnelEvent({
    event: 'member_invite_issued',
    orgId: ctx.membership.orgId,
    actorId: session.uid,
    role,
  })

  revalidatePath('/', 'layout')
  return { ok: true, inviteLink, whatsappHref: wa.href }
}

export type MemberOperationMutationResult = { ok: true } | { ok: false; error: string }

export async function updateMemberOperation(
  memberOperationId: string,
  formData: FormData,
): Promise<MemberOperationMutationResult> {
  const r = await requireManagerCtx()
  if (!r.ok) return r
  const parsed = parseMemberOperationForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const invariantErr = await validateServiceUnitIntersection(
    r.ctx.membership.orgId,
    parsed.catalogServiceIds,
    parsed.unitIds,
  )
  if (invariantErr) return { ok: false, error: invariantErr }

  const { taxIdentity, defaultCommission, unitIds, catalogServiceIds } = parsed
  const orgId = r.ctx.membership.orgId
  let found = true
  const failed = await attempt(async () => {
    found = await updateMemberOperationRow(orgId, memberOperationId, {
      defaultCommission,
      unitIds,
      catalogServiceIds,
    })
    if (found) await writeMemberOperationPii(orgId, memberOperationId, { taxIdentity })
  })
  if (failed) return failed
  if (!found) return { ok: false, error: 'Profissional não encontrado' }

  revalidatePath('/', 'layout')
  return { ok: true }
}

export async function deleteMemberOperation(
  memberOperationId: string,
): Promise<MemberOperationMutationResult> {
  const r = await requireOwnerCtx()
  if (!r.ok) return r
  if (!(await canDeleteMemberOperation(r.ctx.membership.orgId, memberOperationId))) {
    return { ok: false, error: 'Profissional tem vínculo ativo — desative ou remova do time.' }
  }
  try {
    await deleteMemberOperationRow(r.ctx.membership.orgId, memberOperationId)
  } catch (err) {
    if (isForeignKeyViolation(err)) {
      return {
        ok: false,
        error: 'Não é possível excluir este profissional: há agendamentos vinculados a ele.',
      }
    }
    return { ok: false as const, error: messageForCategory(classifyError(err)) }
  }
  revalidatePath('/', 'layout')
  return { ok: true }
}

export type ChangeRoleResult = { ok: true } | { ok: false; error: string }

const ASSIGNABLE_ROLES: readonly Role[] = ['manager', 'member_operator', 'receptionist'] as const

export async function changeMemberRole(
  targetUserId: string,
  newRole: Role,
): Promise<ChangeRoleResult> {
  const r = await requireManagerCtx()
  if (!r.ok) return r
  const { orgId } = r.ctx.membership

  if (!ASSIGNABLE_ROLES.includes(newRole)) {
    return { ok: false, error: 'Invalid target role' }
  }
  if (targetUserId === r.ctx.session.uid) {
    return { ok: false, error: 'Cannot change your own role' }
  }

  const membershipId = membershipDocId(orgId, targetUserId)
  const member = await getMembership(orgId, targetUserId)
  if (!member) return { ok: false, error: 'Member not found' }
  if (member.role === 'owner') return { ok: false, error: 'Cannot change the owner role' }
  if (member.role === newRole) return { ok: true }

  const willBeMemberOperator = newRole === 'member_operator'

  const proStep = await resolveMemberOperatorRoleStep({
    orgId,
    targetUserId,
    willBeMemberOperator,
  })
  const failed = await attempt(async () => {
    await patchMembership(orgId, membershipId, {
      role: newRole,
      permissions: defaultPermissionsForRole(newRole),
    })
    if (proStep.kind === 'create') await insertMemberOperation(proStep.memberOperation)
  })
  if (failed) return failed
  revalidatePath('/', 'layout')
  revalidatePath(`/team/${targetUserId}`)
  return { ok: true }
}

export type SetMemberStatusResult = { ok: true } | { ok: false; error: string }

export async function setMemberStatus(
  targetUserId: string,
  status: Extract<Membership['status'], 'active' | 'suspended'>,
): Promise<SetMemberStatusResult> {
  const r = await requireManagerCtx()
  if (!r.ok) return r
  const { orgId } = r.ctx.membership
  const actorId = r.ctx.session.uid

  if (status !== 'active' && status !== 'suspended') {
    return { ok: false, error: 'Invalid target status' }
  }
  if (targetUserId === actorId) {
    return { ok: false, error: 'Cannot deactivate your own membership' }
  }

  const membershipId = membershipDocId(orgId, targetUserId)
  const member = await getMembership(orgId, targetUserId)
  if (!member) return { ok: false, error: 'Member not found' }
  if (member.role === 'owner') return { ok: false, error: 'Cannot deactivate the owner' }
  if (member.status === status) return { ok: true }

  const failed = await attempt(() => patchMembership(orgId, membershipId, { status }))
  if (failed) return failed

  revalidatePath('/', 'layout')
  revalidatePath(`/team/${targetUserId}`)
  return { ok: true }
}

export type RemoveMemberResult =
  { ok: true; warnings: OffboardWarning[] } | { ok: false; error: string }

export async function removeMemberFromTeam(targetUserId: string): Promise<RemoveMemberResult> {
  const r = await requireManagerCtx()
  if (!r.ok) return r
  const { orgId } = r.ctx.membership
  const actorId = r.ctx.session.uid

  if (targetUserId === actorId) {
    return { ok: false, error: 'Cannot remove yourself from the team' }
  }

  const result = await offboardMemberInOrg(orgId, targetUserId)
  if (!result.ok) return result

  if (result.warnings.length === 0) {
    revalidatePath('/', 'layout')
    revalidatePath(`/team/${targetUserId}`)
  }
  return { ok: true, warnings: result.warnings }
}

export type SaveMemberResult = { ok: true } | { ok: false; error: string }

export async function saveMember(formData: FormData): Promise<SaveMemberResult> {
  const r = await requireManagerCtx()
  if (!r.ok) return r
  const orgId = r.ctx.membership.orgId
  const targetUserId = formString(formData, 'targetUserId')
  const role = formString(formData, 'role')
  if (!isRole(role) || role === 'owner') return { ok: false, error: 'Papel inválido' }

  const member = await getMembership(orgId, targetUserId)
  if (!member) return { ok: false, error: 'Membro não encontrado' }
  if (member.role === 'owner') return { ok: false, error: 'O dono acessa todas as unidades' }

  if (role !== member.role) {
    const roleResult = await changeMemberRole(targetUserId, role)
    if (!roleResult.ok) return roleResult
  }

  const unitIds = parseUnitAccess(formData)
  if (unitIds !== null && unitIds.length === 0) {
    return { ok: false, error: 'Escolha ao menos uma unidade' }
  }
  const failed = await attempt(() => setMemberUnits(orgId, member.id, unitIds))
  if (failed) return failed

  if (role === 'member_operator') {
    const opResult = await saveMemberOperationFromForm(orgId, targetUserId, formData)
    if (!opResult.ok) return opResult
  }

  revalidatePath('/', 'layout')
  return { ok: true }
}

function parseUnitAccess(formData: FormData): string[] | null {
  if (formData.get('allUnits') === 'on') return null
  return formData.getAll('unitIds').filter((u): u is string => typeof u === 'string' && u !== '')
}

async function saveMemberOperationFromForm(
  orgId: string,
  userId: string,
  formData: FormData,
): Promise<SaveMemberResult> {
  const operation = await getMemberOperationByUserId(orgId, userId)
  if (!operation) return { ok: false, error: 'Profissional não encontrado' }
  const operationForm = new FormData()
  for (const [key, value] of formData.entries()) {
    if (key !== 'unitIds') operationForm.append(key, value)
  }
  for (const unitId of operation.unitIds) operationForm.append('unitIds', unitId)
  return updateMemberOperation(operation.id, operationForm)
}
