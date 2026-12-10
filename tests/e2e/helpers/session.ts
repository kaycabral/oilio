import { createIdentity } from '@/shared/auth/identity-provisioning'
import { expect, type BrowserContext, type Page } from '@playwright/test'
import { appBaseUrl } from './app-env'

export async function createE2EIdentity(email: string, password: string): Promise<string> {
  const { uid } = await createIdentity(adminDb(), { email, password })
  return uid
}

export type SeedOrgInput = {
  slotMinutes?: 5 | 10 | 15 | 30
  hasBusinessHours?: boolean
  unitCount?: number
  memberOperationCount?: number
  memberOperationOperationalStatus?: 'incomplete' | 'operational'
  vertical?: 'barbershop' | 'auto_wash' | 'auto_detailing' | 'other'
  cancellationPolicy?: { enabled: boolean; minNoticeMinutes: number }
  tier?: 'free' | 'pro'
}

export type SeededOrg = {
  uid: string
  email: string
  password: string
  orgId: string
  unitIds: string[]
  memberOperationIds: string[]
}

import {
  defaultPermissionsForRole,
  deriveOperationalStatus,
  EMPTY_BUSINESS_HOURS,
  goalDocId,
  membershipDocId,
  Role as RoleSchema,
  type AgendaBlock,
  type AllowedTimeScope,
  type Appointment,
  type BookingLimits,
  type BusinessHours,
  type CatalogItem,
  type CatalogProductItem,
  type CatalogServiceItem,
  type Category,
  type Charge,
  type Commission,
  type Goal,
  type MeasureUnit,
  type Membership,
  type MembershipPermissions,
  type Order,
  type OrderCoverage,
  type OrderItem,
  type Role,
  type StoredCustomer,
  type StoredInvite,
  type StoredMemberOperation,
  type StoredOrg,
  type StoredUnit,
  type Subscription,
  type SubscriptionPeriod,
  type SubscriptionPlan,
  type SubscriptionPlanSnapshot,
  type SubscriptionStatus,
  type UnitPii,
  type User,
} from '@/domain'
import { SupabaseProductSource } from '@/product'
import type { TablesUpdate } from '@/shared/db/database.types'
import { agendaBlockToRow } from '@/shared/db/mappers/agenda-block'
import { appointmentFromRow, appointmentToRow } from '@/shared/db/mappers/appointment'
import {
  catalogItemFromRow,
  catalogItemToRow,
  catalogItemUnitRows,
} from '@/shared/db/mappers/catalog-item'
import { categoryToRow } from '@/shared/db/mappers/category'
import { chargeToRow } from '@/shared/db/mappers/charge'
import { commissionToRow } from '@/shared/db/mappers/commission'
import { customerToRow } from '@/shared/db/mappers/customer'
import { goalToRow } from '@/shared/db/mappers/goal'
import { inviteToRow } from '@/shared/db/mappers/invite'
import {
  memberOperationFromRow,
  memberOperationServiceRows,
  memberOperationToRow,
  memberOperationUnitRows,
} from '@/shared/db/mappers/member-operation'
import { membershipFromRow, membershipToRow } from '@/shared/db/mappers/membership'
import { orderToRow } from '@/shared/db/mappers/order'
import { orgToRow } from '@/shared/db/mappers/org'
import { orgBillingToRow } from '@/shared/db/mappers/org-billing'
import { subscriptionFromRow, subscriptionToRow } from '@/shared/db/mappers/subscription'
import {
  subscriptionPlanIncludedCategoryRows,
  subscriptionPlanIncludedItemRows,
  subscriptionPlanToRow,
  subscriptionPlanUnitAllowlistRows,
} from '@/shared/db/mappers/subscription-plan'
import { unitPiiToRow, unitToRow } from '@/shared/db/mappers/unit'
import { unitBillingToRow } from '@/shared/db/mappers/unit-billing'
import { userFromRow, userToRow } from '@/shared/db/mappers/user'
import { must } from '@/shared/db/query'
import { buildStoredCustomer, buildUser } from '@/shared/fixtures/domain-builders'
import { buildAddress } from '@/shared/fixtures/seed-domain-builders'
import { createHash, randomBytes, randomInt } from 'node:crypto'
import { adminDb, rowRef, selectRows, type RowRef, type TableName } from './admin-db'

function uniqueSuffix() {
  return `${Date.now()}-${randomBytes(4).toString('hex')}`
}

export function uniqueWhatsapp(): string {
  return `55119${String(randomInt(100_000_000)).padStart(8, '0')}`
}

export function uniqueNationalWhatsapp(): string {
  return uniqueWhatsapp().slice(2)
}

export async function seedGoal(
  orgId: string,
  unitId: string,
  period: string,
  targetCents: number,
): Promise<void> {
  const id = goalDocId('profit', unitId, period)
  const now = new Date().toISOString()
  const doc: Goal = {
    id,
    orgId,
    unitId,
    period,
    type: 'profit',
    targetCents,
    createdAt: now,
    updatedAt: now,
  }
  await seedGoalDoc(orgId, doc)
}

export async function seedOrg(input: SeedOrgInput = {}): Promise<SeededOrg> {
  const {
    slotMinutes = 15,
    hasBusinessHours = true,
    unitCount = 1,
    memberOperationCount = 1,
    memberOperationOperationalStatus = 'operational',
    vertical = 'barbershop',
    cancellationPolicy,
    tier = 'pro',
  } = input

  const password = 'E2E12345!'
  const email = `e2e+${uniqueSuffix()}@example.com`

  const uid = await createE2EIdentity(email, password)

  const orgId = `e2e-org-${uniqueSuffix()}`
  const now = new Date().toISOString()

  const address: StoredUnit['address'] = buildAddress()

  const businessHours: BusinessHours = hasBusinessHours
    ? {
        monday: { open: '09:00', close: '18:00' },
        tuesday: { open: '09:00', close: '18:00' },
        wednesday: { open: '09:00', close: '18:00' },
        thursday: { open: '09:00', close: '18:00' },
        friday: { open: '09:00', close: '18:00' },
        saturday: null,
        sunday: null,
      }
    : EMPTY_BUSINESS_HOURS

  const orgDoc: StoredOrg = {
    id: orgId,
    name: `E2E ${orgId}`,
    slug: `e2e-${orgId}`.toLowerCase(),
    vertical,
    ownerUserId: uid,
    branding: { logoUrl: null, bannerUrl: null, description: null },
    createdAt: now,
    updatedAt: now,
  }
  await putUserDoc(
    buildUser(uid, now, {
      email,
      displayName: 'E2E Owner',
      emailVerified: true,
      currentOrgId: null,
      mobile: uniqueWhatsapp(),
      birthDate: '1990-01-01',
      completionCompleted: true,
      claimedAt: now,
    }),
  )
  await seedOrgDoc(orgId, orgDoc)

  if (tier !== 'free') {
    await seedOrgBilling(orgId, { tier, unitQuantity: unitCount })
  }

  const membershipId = `${orgId}_${uid}`
  const ownerMembership: Membership = {
    id: membershipId,
    orgId,
    userId: uid,
    role: 'owner',
    status: 'active',
    invitedBy: null,
    joinedAt: now,
    updatedAt: now,
    accessUnitIds: null,
    permissions: defaultPermissionsForRole('owner'),
  }
  await seedMembershipDoc(ownerMembership)

  must(await adminDb().from('users').update({ current_org_id: orgId }).eq('uid', uid))

  const unitIds: string[] = []
  for (let i = 0; i < unitCount; i++) {
    const unitId = `e2e-unit-${uniqueSuffix()}`
    unitIds.push(unitId)
    const unitDoc: StoredUnit = {
      id: unitId,
      orgId,
      name: `Unidade ${i + 1}`,
      slug: `unidade-${i + 1}`,
      address,
      timezone: 'America/Sao_Paulo',
      agenda: {
        mode: 'appointment',
        businessHours,
        slotMinutes,
        cancellationPolicy: {
          enabled: cancellationPolicy?.enabled ?? false,
          minNoticeMinutes: cancellationPolicy?.minNoticeMinutes ?? 120,
        },
        confirmationTemplates: { confirmation: '', reminder: '', cancellation: '' },
      },
      archivedAt: null,
      fiscal: { kind: 'informal' },
      createdAt: now,
      updatedAt: now,
    }
    await seedUnitDoc(orgId, unitId, unitDoc)
    const unitPii: UnitPii = { mobile: '5511900000000', email: null }
    await upsertUnitsPii(orgId, unitId, unitPii)
  }

  if (tier !== 'free') {
    await seedUnitsBilling(orgId, unitIds, { tier })
  }

  const operationalServiceId =
    memberOperationCount > 0 && memberOperationOperationalStatus !== 'incomplete'
      ? await seedService(orgId, {
          name: 'Serviço base',
          durationMinutes: 30,
          priceCents: 5000,
          publicVisible: true,
          unitIds: [...unitIds],
        })
      : null

  const memberOperationIds: string[] = []
  for (let i = 0; i < memberOperationCount; i++) {
    const pid = `e2e-prof-${uniqueSuffix()}`
    memberOperationIds.push(pid)
    const proUid = `e2e-prof-user-${pid}`
    const wantsOperational = memberOperationOperationalStatus !== 'incomplete'
    await putUserDoc(
      buildUser(proUid, now, {
        email: `prof-${i + 1}-${pid}@e2e.local`,
        displayName: `Profissional ${i + 1}`,
        emailVerified: true,
        currentOrgId: orgId,
        ...(wantsOperational ? { mobile: uniqueWhatsapp(), completionCompleted: true } : {}),
        claimedAt: now,
      }),
    )
    const proDoc: StoredMemberOperation = {
      id: pid,
      orgId,
      userId: proUid,
      defaultCommission: null,
      unitIds: [...unitIds],
      catalogServiceIds: operationalServiceId ? [operationalServiceId] : [],
      createdAt: now,
      updatedAt: now,
    }
    const proMembershipId = `${orgId}_${proUid}`
    const proMembership: Membership = {
      id: proMembershipId,
      orgId,
      userId: proUid,
      role: 'member_operator',
      status: 'active',
      invitedBy: uid,
      joinedAt: now,
      updatedAt: now,
      accessUnitIds: null,
      permissions: defaultPermissionsForRole('member_operator'),
    }
    await seedMembershipDoc(proMembership)
    await seedMemberOperationDoc(orgId, proDoc)
  }

  return { uid, email, password, orgId, unitIds, memberOperationIds }
}

async function readMembershipDoc(membershipId: string): Promise<Membership> {
  const row = must(
    await adminDb().from('memberships').select('*').eq('id', membershipId).maybeSingle(),
  )
  if (!row) throw new Error(`setMembership*: membership ${membershipId} not found`)
  return membershipFromRow(row)
}

export async function assignCustomRole(
  orgId: string,
  membershipId: string,
  permissions: Partial<Record<keyof MembershipPermissions, boolean>>,
): Promise<string> {
  const roleId = `e2e-role-${uniqueSuffix()}`
  const db = adminDb()
  must(
    await db.from('org_roles').insert({
      org_id: orgId,
      id: roleId,
      name: `Cargo ${roleId}`,
      permissions,
    }),
  )
  must(await db.from('memberships').update({ role_id: roleId }).eq('id', membershipId))
  return roleId
}

export async function setMembershipRole(membershipId: string, role: string): Promise<void> {
  const current = await readMembershipDoc(membershipId)
  const nextRole = RoleSchema.parse(role)
  await writeMembership({
    ...current,
    role: nextRole,
    permissions: defaultPermissionsForRole(nextRole),
  })
}

export async function setSubscriptionStatus(
  orgId: string,
  subscriptionId: string,
  status: SubscriptionStatus,
): Promise<void> {
  const db = adminDb()
  const row = must(
    await db
      .from('subscriptions')
      .select('*')
      .eq('org_id', orgId)
      .eq('id', subscriptionId)
      .maybeSingle(),
  )
  if (!row) throw new Error(`setSubscriptionStatus: subscription ${subscriptionId} not found`)
  const next: Subscription = { ...subscriptionFromRow(row), status }
  must(
    await db
      .from('subscriptions')
      .update({ ...subscriptionToRow(next), updated_at: new Date().toISOString() })
      .eq('org_id', orgId)
      .eq('id', subscriptionId),
  )
}

export async function revokeMemberOperationMembership(
  orgId: string,
  memberOperationId: string,
): Promise<void> {
  const row = must(
    await adminDb()
      .from('member_operations')
      .select('user_id')
      .eq('org_id', orgId)
      .eq('id', memberOperationId)
      .maybeSingle(),
  )
  if (!row) throw new Error(`revokeMemberOperationMembership: ${memberOperationId} not found`)
  const current = await readMembershipDoc(`${orgId}_${row.user_id}`)
  await writeMembership({ ...current, status: 'revoked', updatedAt: new Date().toISOString() })
}

export async function setMembershipUnitId(
  membershipId: string,
  unitId: string | null,
): Promise<void> {
  const current = await readMembershipDoc(membershipId)
  const demote = unitId !== null && current.role === 'owner'
  await writeMembership({
    ...current,
    ...(demote ? { role: 'manager', permissions: defaultPermissionsForRole('manager') } : {}),
    accessUnitIds: unitId ? [unitId] : null,
  })
}

export async function seedMember(
  orgId: string,
  opts: {
    role: 'manager' | 'member_operator' | 'receptionist'
    displayName: string
    unitId?: string | null
  },
): Promise<{ userId: string }> {
  const userId = `e2e-member-${uniqueSuffix()}`
  const now = new Date().toISOString()
  await putUserDoc(
    buildUser(userId, now, {
      email: `${userId}@e2e.local`,
      displayName: opts.displayName,
      emailVerified: true,
      currentOrgId: orgId,
      mobile: uniqueWhatsapp(),
      completionCompleted: true,
      claimedAt: now,
    }),
  )
  const membershipId = `${orgId}_${userId}`
  const permissions: MembershipPermissions = {
    canHaveAgenda: false,
    canManageOwnAgenda: false,
    canCreateAppointment: true,
    canCancelAppointment: true,
    canManageCustomers: true,
    canManageCatalog: false,
    canManageOperators: false,
    canViewFinancials: false,
    canManagePlans: false,
    canManageSubscriptions: false,
    canManageBilling: false,
    canBeBooked: false,
    canEarnCommission: false,
    canCharge: true,
  }
  const membership: Membership = {
    id: membershipId,
    orgId,
    userId,
    role: opts.role,
    status: 'active',
    invitedBy: null,
    joinedAt: now,
    updatedAt: now,
    accessUnitIds: opts.unitId ? [opts.unitId] : null,
    permissions,
  }
  await seedMembershipDoc(membership)
  return { userId }
}

export async function seedMembershipFor(
  orgId: string,
  userId: string,
  opts: { role: Role; unitId?: string | null },
): Promise<string> {
  const now = new Date().toISOString()
  const membershipId = membershipDocId(orgId, userId)
  const membership: Membership = {
    id: membershipId,
    orgId,
    userId,
    role: opts.role,
    status: 'active',
    invitedBy: null,
    joinedAt: now,
    updatedAt: now,
    accessUnitIds: opts.unitId ? [opts.unitId] : null,
    permissions: defaultPermissionsForRole(opts.role),
  }
  await seedMembershipDoc(membership)
  return membershipId
}

export async function seedLoginableMemberOperation(
  orgId: string,
  opts: { unitIds: string[]; catalogServiceIds?: string[]; displayName?: string },
): Promise<{ uid: string; email: string; password: string; memberOperationId: string }> {
  const auth = await seedAuthUser()
  const now = new Date().toISOString()
  const memberOperationId = `e2e-prof-${uniqueSuffix()}`

  await putUserDoc(
    buildUser(auth.uid, now, {
      email: auth.email,
      displayName: opts.displayName ?? 'E2E Profissional',
      emailVerified: true,
      currentOrgId: orgId,
      mobile: uniqueWhatsapp(),
      birthDate: '1990-01-01',
      completionCompleted: true,
      claimedAt: now,
    }),
  )

  const proDoc: StoredMemberOperation = {
    id: memberOperationId,
    orgId,
    userId: auth.uid,
    defaultCommission: null,
    unitIds: [...opts.unitIds],
    catalogServiceIds: [...(opts.catalogServiceIds ?? [])],
    createdAt: now,
    updatedAt: now,
  }
  const membership: Membership = {
    id: membershipDocId(orgId, auth.uid),
    orgId,
    userId: auth.uid,
    role: 'member_operator',
    status: 'active',
    invitedBy: null,
    joinedAt: now,
    updatedAt: now,
    accessUnitIds: null,
    permissions: defaultPermissionsForRole('member_operator'),
  }
  await seedMembershipDoc(membership)
  await seedMemberOperationDoc(orgId, proDoc)

  return { ...auth, memberOperationId }
}

export async function seedLoginableMemberWithoutProfile(
  orgId: string,
  opts: { displayName?: string } = {},
): Promise<{ uid: string; email: string; password: string }> {
  const auth = await seedAuthUser()
  const now = new Date().toISOString()
  await putUserDoc(
    buildUser(auth.uid, now, {
      email: auth.email,
      displayName: opts.displayName ?? 'E2E Sem Perfil',
      emailVerified: true,
      currentOrgId: orgId,
      mobile: uniqueWhatsapp(),
      birthDate: '1990-01-01',
      completionCompleted: true,
      claimedAt: now,
    }),
  )
  const membership: Membership = {
    id: membershipDocId(orgId, auth.uid),
    orgId,
    userId: auth.uid,
    role: 'member_operator',
    status: 'active',
    invitedBy: null,
    joinedAt: now,
    updatedAt: now,
    accessUnitIds: null,
    permissions: defaultPermissionsForRole('member_operator'),
  }
  await seedMembershipDoc(membership)
  return auth
}

export async function seedAdditionalOrg(
  uid: string,
  opts: { name?: string; unitCount?: number } = {},
): Promise<{ orgId: string; unitIds: string[] }> {
  const unitCount = opts.unitCount ?? 1
  const orgId = `e2e-org-${uniqueSuffix()}`
  const now = new Date().toISOString()
  const name = opts.name ?? `E2E ${orgId}`

  const orgDoc: StoredOrg = {
    id: orgId,
    name,
    slug: `e2e-${orgId}`.toLowerCase(),
    vertical: 'barbershop',
    ownerUserId: uid,
    branding: { logoUrl: null, bannerUrl: null, description: null },
    createdAt: now,
    updatedAt: now,
  }
  await seedOrgDoc(orgId, orgDoc)

  const membershipId = `${orgId}_${uid}`
  const membership: Membership = {
    id: membershipId,
    orgId,
    userId: uid,
    role: 'owner',
    status: 'active',
    invitedBy: null,
    joinedAt: now,
    updatedAt: now,
    accessUnitIds: null,
    permissions: defaultPermissionsForRole('owner'),
  }
  await seedMembershipDoc(membership)

  const unitIds: string[] = []
  for (let i = 0; i < unitCount; i++) {
    const unitId = `e2e-unit-${uniqueSuffix()}`
    unitIds.push(unitId)
    const unitDoc: StoredUnit = {
      id: unitId,
      orgId,
      name: `${name} Unidade ${i + 1}`,
      slug: `unidade-${i + 1}`,
      address: buildAddress(),
      timezone: 'America/Sao_Paulo',
      agenda: {
        mode: 'appointment',
        businessHours: EMPTY_BUSINESS_HOURS,
        slotMinutes: 15,
        cancellationPolicy: { enabled: false, minNoticeMinutes: 120 },
        confirmationTemplates: { confirmation: '', reminder: '', cancellation: '' },
      },
      archivedAt: null,
      fiscal: { kind: 'informal' },
      createdAt: now,
      updatedAt: now,
    }
    await seedUnitDoc(orgId, unitId, unitDoc)
    const unitPii: UnitPii = { mobile: '5511900000000', email: null }
    await upsertUnitsPii(orgId, unitId, unitPii)
  }

  return { orgId, unitIds }
}

export type SeedAppointmentInput = {
  orgId: string
  unitId: string
  memberOperationId: string
  customerId: string
  serviceId: string
  startAt: string
  endAt: string
  status?: 'scheduled' | 'completed' | 'cancelled' | 'no_show'
  servicePriceCentsSnapshot?: number
  serviceDurationMinutesSnapshot?: number
  commissionSnapshot?: { kind: 'percentage' | 'fixed'; value: number } | null
  cancellationPolicySnapshot?: { enabled: boolean; minNoticeMinutes: number } | null
}

async function readCustomerUserId(orgId: string, customerId: string): Promise<string> {
  const row = await readRow('customers', rowRef(orgId, customerId))
  const uid = row?.user_id
  if (typeof uid !== 'string' || !uid) {
    throw new Error(`seedAppointment: customer ${customerId} has no userId`)
  }
  return uid
}

async function firstUnitIdForOrg(orgId: string): Promise<string> {
  const rows = await rowsWhere('units', 'org_id', orgId)
  const id = rows[0]?.id
  if (typeof id !== 'string' || !id) {
    throw new Error(`firstUnitIdForOrg: org ${orgId} has no unit row`)
  }
  return id
}

async function firstSubscriptionIdForOrg(orgId: string, unitId?: string): Promise<string> {
  const rows = await rowsWhere('subscriptions', 'org_id', orgId)
  const row = unitId ? (rows.find((r) => r.unit_id === unitId) ?? rows[0]) : rows[0]
  const id = row?.id
  if (typeof id !== 'string' || !id) {
    throw new Error(
      `firstSubscriptionIdForOrg: org ${orgId}${unitId ? ` unit ${unitId}` : ''} has no subscription row`,
    )
  }
  return id
}

async function firstCustomerIdForOrg(orgId: string): Promise<string> {
  const rows = await rowsWhere('customers', 'org_id', orgId)
  const id = rows[0]?.id
  if (typeof id !== 'string' || !id) {
    throw new Error(`firstCustomerIdForOrg: org ${orgId} has no customer row`)
  }
  return id
}

async function firstOrderIdForOrg(orgId: string): Promise<string> {
  const rows = await rowsWhere('orders', 'org_id', orgId)
  const id = rows[0]?.id
  if (typeof id !== 'string' || !id) {
    throw new Error(`firstOrderIdForOrg: org ${orgId} has no order row`)
  }
  return id
}

async function readMemberOperationUserId(
  orgId: string,
  memberOperationId: string,
): Promise<string | null> {
  const row = await readRow('member_operations', rowRef(orgId, memberOperationId))
  const uid = row?.user_id
  return typeof uid === 'string' && uid ? uid : null
}

export type ReadMemberOperationResult = { id: string; operationalStatus: string }

export async function readMemberOperationByUserId(
  orgId: string,
  userId: string,
): Promise<ReadMemberOperationResult | null> {
  const row = must(
    await adminDb()
      .from('member_operations')
      .select('*')
      .eq('org_id', orgId)
      .eq('user_id', userId)
      .maybeSingle(),
  )
  if (!row) return null
  const stored = memberOperationFromRow(row)
  const user = await readUser(stored.userId)
  const operationalStatus = deriveOperationalStatus({
    inviteAccepted: true,
    mobile: user?.mobile ?? null,
    unitIds: stored.unitIds,
    catalogServiceIds: stored.catalogServiceIds,
  })
  return { id: stored.id, operationalStatus }
}

async function ensureMemberOperationExists(
  orgId: string,
  memberOperationId: string,
): Promise<void> {
  if (await rowExists('member_operations', rowRef(orgId, memberOperationId))) return
  const now = new Date().toISOString()
  const proUid = `e2e-prof-user-${memberOperationId}`
  const membershipId = membershipDocId(orgId, proUid)
  if (!(await rowExists('memberships', rowRef(orgId, membershipId)))) {
    await seedMembershipDoc({
      id: membershipId,
      orgId,
      userId: proUid,
      role: 'member_operator',
      status: 'active',
      invitedBy: null,
      joinedAt: now,
      updatedAt: now,
      accessUnitIds: null,
      permissions: defaultPermissionsForRole('member_operator'),
    })
  }
  const doc: StoredMemberOperation = {
    id: memberOperationId,
    orgId,
    userId: proUid,
    defaultCommission: null,
    unitIds: [],
    catalogServiceIds: [],
    createdAt: now,
    updatedAt: now,
  }
  await seedMemberOperationDoc(orgId, doc)
}

async function ensureServiceExists(orgId: string, serviceId: string): Promise<void> {
  if (await rowExists('catalog_items', rowRef(orgId, serviceId))) return
  const now = new Date().toISOString()
  const doc: CatalogServiceItem = {
    id: serviceId,
    orgId,
    kind: 'service',
    name: 'Corte',
    categoryId: null,
    priceCents: 5000,
    commission: null,
    unitIds: [PLACEHOLDER_UNIT_ID],
    unitOverrides: null,
    publicVisible: false,
    priceVisibility: 'visible',
    active: true,
    archivedAt: null,
    durationMinutes: 30,
    requiredResources: [],
    createdAt: now,
    updatedAt: now,
  }
  await seedCatalogItemDoc(orgId, serviceId, doc)
}

export async function seedAppointment(input: SeedAppointmentInput): Promise<string> {
  const id = `e2e-appt-${uniqueSuffix()}`
  const now = new Date().toISOString()
  await ensureMemberOperationExists(input.orgId, input.memberOperationId)
  await ensureServiceExists(input.orgId, input.serviceId)
  const customerUserId = await readCustomerUserId(input.orgId, input.customerId)
  const memberOperatorUserId = await readMemberOperationUserId(input.orgId, input.memberOperationId)
  const doc: Appointment = {
    id,
    orgId: input.orgId,
    unitId: input.unitId,
    memberOperationId: input.memberOperationId,
    customerId: input.customerId,
    serviceId: input.serviceId,
    startAt: input.startAt,
    endAt: input.endAt,
    status: input.status ?? 'scheduled',
    servicePriceCentsSnapshot: input.servicePriceCentsSnapshot ?? 5000,
    serviceDurationMinutesSnapshot: input.serviceDurationMinutesSnapshot ?? 30,
    commissionSnapshot: input.commissionSnapshot ?? null,
    cancellationPolicySnapshot: input.cancellationPolicySnapshot ?? null,
    customerUserId,
    memberOperatorUserId,
    attribution: null,
    createdAt: now,
    updatedAt: now,
  }
  const memberId = await memberIdOf(input.orgId, input.memberOperationId)
  if (memberId === null)
    throw new Error(`seedAppointment: no member for ${input.memberOperationId}`)
  must(await adminDb().from('appointments').insert(appointmentToRow(doc, memberId)))
  return id
}

export async function seedCustomer(
  orgId: string,
  opts: {
    name?: string
    mobile?: string | null
    email?: string | null
    document?: string | null
    userId?: string
    avatarUrl?: string | null
  } = {},
): Promise<string> {
  const customerId = `e2e-cust-${uniqueSuffix()}`
  const userId = opts.userId ?? `e2e-user-${uniqueSuffix()}`
  const now = new Date().toISOString()
  const name = opts.name ?? `Cliente ${customerId.slice(-4)}`

  await putUserDoc(
    buildUser(userId, now, {
      email: opts.email ?? null,
      displayName: name,
      avatarUrl: opts.avatarUrl ?? null,
      mobile: opts.mobile ?? null,
    }),
  )

  const customerDoc: StoredCustomer = buildStoredCustomer(customerId, orgId, userId, now)
  await seedCustomerDoc(orgId, customerDoc)
  await seedOrgLink(userId, orgId)
  return customerId
}

export async function seedCustomerShadowForUser(orgId: string, userId: string): Promise<string> {
  const customerId = `e2e-cust-${uniqueSuffix()}`
  const now = new Date().toISOString()
  await seedCustomerDoc(orgId, buildStoredCustomer(customerId, orgId, userId, now))
  await seedOrgLink(userId, orgId)
  return customerId
}

export async function blockedSubjectMarkerExists(orgId: string, userId: string): Promise<boolean> {
  const rows = await rowsWhere('customers', 'user_id', userId)
  return rows.some((r) => r.org_id === orgId && r.archived_at !== null)
}

export async function seedOrgLink(userId: string, orgId: string): Promise<void> {
  must(
    await adminDb()
      .from('org_links')
      .upsert(
        { user_id: userId, org_id: orgId, linked_at: new Date().toISOString() },
        { onConflict: 'user_id,org_id', ignoreDuplicates: true },
      ),
  )
}

export async function seedOrgBilling(
  orgId: string,
  opts: {
    tier: 'pro'
    billingCycle?: 'monthly' | 'annual'
    unitQuantity?: number
  },
): Promise<void> {
  const now = new Date().toISOString()
  must(
    await adminDb()
      .from('org_billing')
      .upsert(
        orgBillingToRow({
          id: orgId,
          orgId,
          tier: opts.tier,
          status: 'active',
          billingCycle: opts.billingCycle ?? 'monthly',
          unitQuantity: opts.unitQuantity ?? 1,
          stripeCustomerId: `cus_seed_${orgId}`,
          stripeSubscriptionId: `sub_seed_${orgId}`,
          currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          cancelAtPeriodEnd: false,
          paymentDueSince: null,
          createdAt: now,
          updatedAt: now,
        }),
        { onConflict: 'org_id' },
      ),
  )
}

/** @remarks A paid Pro subscription for each unit (per-unit billing, #240). */
export async function seedUnitsBilling(
  orgId: string,
  unitIds: readonly string[],
  opts: { tier: 'pro'; billingCycle?: 'monthly' | 'annual' },
): Promise<void> {
  const now = new Date().toISOString()
  const rows = unitIds.map((unitId) =>
    unitBillingToRow({
      orgId,
      unitId,
      tier: opts.tier,
      status: 'active',
      billingCycle: opts.billingCycle ?? 'monthly',
      stripeSubscriptionId: `sub_seed_${unitId}`,
      currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      cancelAtPeriodEnd: false,
      paymentDueSince: null,
      createdAt: now,
      updatedAt: now,
    }),
  )
  if (rows.length === 0) return
  must(await adminDb().from('unit_billing').upsert(rows, { onConflict: 'org_id,unit_id' }))
}

export async function readOrgLink(
  userId: string,
  orgId: string,
): Promise<{ orgId: string; linkedAt: string } | null> {
  const rows = await rowsWhere('org_links', 'user_id', userId)
  const row = rows.find((r) => r.org_id === orgId)
  if (!row) return null
  return { orgId: String(row.org_id), linkedAt: String(row.linked_at) }
}

function buildTimeScope(ts: {
  daysOfWeek?: number[]
  hourRange?: { start: string; end: string }
  advanceBookingDays?: number
}): AllowedTimeScope {
  const scope: AllowedTimeScope = {}
  if (ts.daysOfWeek) scope.daysOfWeek = [...ts.daysOfWeek]
  if (ts.hourRange) scope.hourRange = { start: ts.hourRange.start, end: ts.hourRange.end }
  if (typeof ts.advanceBookingDays === 'number') scope.advanceBookingDays = ts.advanceBookingDays
  return scope
}

function buildBookingLimits(limits: {
  maxPerDay?: number
  maxConcurrent?: number
  requireCompleteBeforeNext?: boolean
}): BookingLimits {
  const out: BookingLimits = {}
  if (limits.maxPerDay !== undefined) out.maxPerDay = limits.maxPerDay
  if (limits.maxConcurrent !== undefined) out.maxConcurrent = limits.maxConcurrent
  if (limits.requireCompleteBeforeNext !== undefined) {
    out.requireCompleteBeforeNext = limits.requireCompleteBeforeNext
  }
  return out
}

export async function seedSubscription(
  orgId: string,
  customerId: string,
  opts: {
    planName?: string
    priceCents?: number
    status?: SubscriptionStatus
    unitAllowlist?: string[]
    allowedTimeScope?: {
      daysOfWeek?: number[]
      hourRange?: { start: string; end: string }
      advanceBookingDays?: number
    }
    bookingLimits?: {
      maxPerDay?: number
      maxConcurrent?: number
      requireCompleteBeforeNext?: boolean
    }
    usageLimit?: { kind: 'unlimited' } | { kind: 'count'; quantity: number }
    consumed?: number
    includedCategoryIds?: string[]
    includedItemIds?: string[]
    planId?: string
    unitId?: string
  } = {},
): Promise<string> {
  const subId = `e2e-sub-${uniqueSuffix()}`
  const now = new Date().toISOString()
  const startAt = new Date().toISOString()
  const endAt = new Date(Date.now() + 30 * 86400_000).toISOString()
  const planName = opts.planName ?? 'Plano Mensal Corte'
  const priceCents = opts.priceCents ?? 9000
  const status = opts.status ?? 'active'

  const customerUserId = await readCustomerUserId(orgId, customerId)
  const unitId = opts.unitId ?? (await firstUnitIdForOrg(orgId))

  const plan: SubscriptionPlanSnapshot = {
    planId: opts.planId ?? 'e2e-plan',
    name: planName,
    priceCents,
    billingCycle: 'monthly',
    includedItemIds: [...(opts.includedItemIds ?? [])],
    includedCategoryIds: [...(opts.includedCategoryIds ?? [])],
    usageLimit:
      opts.usageLimit && opts.usageLimit.kind === 'count'
        ? { kind: 'count', quantity: opts.usageLimit.quantity }
        : { kind: 'unlimited' },
  }
  if (opts.unitAllowlist) plan.unitAllowlist = [...opts.unitAllowlist]
  if (opts.allowedTimeScope) plan.allowedTimeScope = buildTimeScope(opts.allowedTimeScope)
  if (opts.bookingLimits) plan.bookingLimits = buildBookingLimits(opts.bookingLimits)

  const currentPeriod: SubscriptionPeriod = {
    startAt,
    endAt,
    consumed: opts.consumed ?? 0,
  }
  const doc: Subscription = {
    id: subId,
    orgId,
    unitId,
    customerId,
    customerUserId: customerUserId || null,
    plan,
    status,
    currentPeriod,
    cancelAtPeriodEnd: false,
    nextChargeDate: endAt,
    cancellationReason: null,
    cancelledAt: null,
    pastDueCycles: 0,
    pastDueThreshold: 2,
    createdAt: now,
    updatedAt: now,
  }
  must(await adminDb().from('subscriptions').insert(subscriptionToRow(doc)))
  return subId
}

export async function seedPaidCharge(
  orgId: string,
  opts: {
    unitId: string
    amountCents: number
    paidAt: string
    subscriptionId?: string
    customerId?: string
  },
): Promise<string> {
  const chargeId = `e2e-charge-${uniqueSuffix()}`
  const now = new Date().toISOString()
  const subscriptionId =
    opts.subscriptionId ?? (await firstSubscriptionIdForOrg(orgId, opts.unitId))
  const customerId = opts.customerId ?? (await firstCustomerIdForOrg(orgId))
  const doc: Charge = {
    id: chargeId,
    orgId,
    unitId: opts.unitId,
    subscriptionId,
    customerId,
    amountCents: opts.amountCents,
    periodStartAt: opts.paidAt,
    periodEndAt: opts.paidAt,
    dueDate: opts.paidAt,
    status: 'paid',
    attempts: 1,
    paidAt: opts.paidAt,
    failedAt: null,
    failureReason: null,
    refundedAt: null,
    lastActorUid: null,
    createdAt: now,
    updatedAt: now,
  }
  must(await adminDb().from('charges').insert(chargeToRow(doc)))
  return chargeId
}

export async function seedRazaoRevenue(
  orgId: string,
  opts: { unitId: string; amountCents: number; periodStartAt: string },
): Promise<void> {
  const customerId = await seedCustomer(orgId)
  const subscriptionId = await seedSubscription(orgId, customerId, { unitId: opts.unitId })
  await seedPaidCharge(orgId, {
    unitId: opts.unitId,
    amountCents: opts.amountCents,
    paidAt: opts.periodStartAt,
    subscriptionId,
    customerId,
  })
}

export async function seedService(
  orgId: string,
  opts: {
    name?: string
    category?: string | null
    durationMinutes?: number
    priceCents?: number
    commission?: { kind: 'percentage' | 'fixed'; value: number } | null
    publicVisible?: boolean
    priceVisibility?: 'visible' | 'on_request'
    unitIds?: string[]
    unitOverrides?: Record<string, { priceCents?: number; durationMinutes?: number }> | null
  } = {},
): Promise<string> {
  const id = `e2e-svc-${uniqueSuffix()}`
  const now = new Date().toISOString()
  const commission = opts.commission ?? null
  const unitIds =
    opts.unitIds && opts.unitIds.length > 0 ? [...opts.unitIds] : [PLACEHOLDER_UNIT_ID]
  const unitOverrides: CatalogServiceItem['unitOverrides'] = opts.unitOverrides
    ? Object.fromEntries(
        Object.entries(opts.unitOverrides).map(([uid, o]) => {
          const inner: { priceCents?: number; durationMinutes?: number } = {}
          if (o.priceCents !== undefined) inner.priceCents = o.priceCents
          if (o.durationMinutes !== undefined) inner.durationMinutes = o.durationMinutes
          return [uid, inner]
        }),
      )
    : null

  const catalogDoc: CatalogServiceItem = {
    id,
    orgId,
    kind: 'service',
    name: opts.name ?? 'Corte',
    categoryId: opts.category ?? null,
    priceCents: opts.priceCents ?? 5000,
    commission,
    unitIds,
    unitOverrides,
    publicVisible: opts.publicVisible ?? false,
    priceVisibility: opts.priceVisibility ?? 'visible',
    active: true,
    archivedAt: null,
    durationMinutes: opts.durationMinutes ?? 30,
    requiredResources: [],
    createdAt: now,
    updatedAt: now,
  }
  await seedCatalogItemDoc(orgId, id, catalogDoc)
  return id
}

export async function linkMemberOperationToServices(
  orgId: string,
  memberOperationId: string,
  catalogServiceIds: string[],
): Promise<void> {
  const db = adminDb()
  const row = must(
    await db
      .from('member_operations')
      .select('*')
      .eq('org_id', orgId)
      .eq('id', memberOperationId)
      .maybeSingle(),
  )
  if (!row)
    throw new Error(`linkMemberOperationToServices: memberOperation ${memberOperationId} not found`)
  const next: StoredMemberOperation = {
    ...memberOperationFromRow(row),
    catalogServiceIds: [...catalogServiceIds],
    updatedAt: new Date().toISOString(),
  }
  must(
    await db
      .from('member_operations')
      .update(memberOperationToRow(next))
      .eq('org_id', orgId)
      .eq('id', memberOperationId),
  )
  must(
    await db
      .from('member_operation_services')
      .delete()
      .eq('org_id', orgId)
      .eq('member_operation_id', memberOperationId),
  )
  const services = memberOperationServiceRows(next)
  if (services.length > 0) must(await db.from('member_operation_services').insert(services))
}

export async function seedProduct(
  orgId: string,
  opts: {
    name?: string
    priceCents?: number
    stock?: number
    sku?: string
    measureUnit?: MeasureUnit
    unitIds?: string[]
  } = {},
): Promise<string> {
  const id = `e2e-prod-${uniqueSuffix()}`
  const now = new Date().toISOString()
  const name = opts.name ?? 'Pomada'
  const priceCents = opts.priceCents ?? 3000
  const stock = opts.stock ?? 100
  const sku = opts.sku ?? null
  const unitIds = opts.unitIds ?? [await firstUnitIdForOrg(orgId)]
  const catalogDoc: CatalogProductItem = {
    id,
    orgId,
    kind: 'product',
    name,
    categoryId: null,
    priceCents,
    commission: null,
    unitIds,
    unitOverrides: null,
    publicVisible: false,
    priceVisibility: 'visible',
    active: true,
    archivedAt: null,
    sku,
    unitStock: { [unitIds[0] ?? PLACEHOLDER_UNIT_ID]: stock },
    ...(opts.measureUnit ? { measureUnit: opts.measureUnit } : {}),
    gtin14: null,
    createdAt: now,
    updatedAt: now,
  }
  await seedCatalogItemDoc(orgId, id, catalogDoc)
  return id
}

export async function seedCatalogItem(
  orgId: string,
  opts: {
    kind?: 'service' | 'product'
    name?: string
    categoryId?: string | null
    priceCents?: number
    commission?: { kind: 'percentage' | 'fixed'; value: number } | null
    unitIds?: string[]
    publicVisible?: boolean
    active?: boolean
    durationMinutes?: number
    requiredResources?: string[]
    sku?: string | null
    stock?: number
  } = {},
): Promise<string> {
  const kind = opts.kind ?? 'service'
  const id = `e2e-catalog-${uniqueSuffix()}`
  const now = new Date().toISOString()
  const commission = opts.commission ?? null
  const baseFields = {
    id,
    orgId,
    name: opts.name ?? (kind === 'service' ? 'Corte Catálogo' : 'Pomada Catálogo'),
    categoryId: opts.categoryId ?? null,
    priceCents: opts.priceCents ?? (kind === 'service' ? 5000 : 3000),
    commission,
    unitIds: opts.unitIds && opts.unitIds.length > 0 ? [...opts.unitIds] : [PLACEHOLDER_UNIT_ID],
    unitOverrides: null,
    publicVisible: opts.publicVisible ?? false,
    priceVisibility: 'visible' as const,
    active: opts.active ?? true,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
  }
  const doc: CatalogItem =
    kind === 'service'
      ? {
          ...baseFields,
          kind: 'service',
          durationMinutes: opts.durationMinutes ?? 30,
          requiredResources: [...(opts.requiredResources ?? [])],
        }
      : {
          ...baseFields,
          kind: 'product',
          sku: opts.sku ?? null,
          unitStock: { [baseFields.unitIds[0] ?? PLACEHOLDER_UNIT_ID]: opts.stock ?? 100 },
          gtin14: null,
        }
  await seedCatalogItemDoc(orgId, id, doc)
  return id
}

export async function seedCategory(
  orgId: string,
  opts: {
    name?: string
    icon?: string | null
    color?: string | null
    active?: boolean
    archivedAt?: string | null
  } = {},
): Promise<string> {
  const id = `e2e-cat-${uniqueSuffix()}`
  const now = new Date().toISOString()
  const doc: Category = {
    id,
    orgId,
    name: opts.name ?? 'Cabelo',
    icon: opts.icon ?? null,
    color: opts.color ?? null,
    active: opts.active ?? true,
    archivedAt: opts.archivedAt ?? null,
    createdAt: now,
    updatedAt: now,
  }
  await seedCategoryDoc(orgId, doc)
  return id
}

export async function deleteCategory(orgId: string, categoryId: string): Promise<void> {
  must(await adminDb().from('categories').delete().eq('org_id', orgId).eq('id', categoryId))
}

export async function seedUnit(
  orgId: string,
  opts: { name?: string; slug?: string; archivedAt?: string | null } = {},
): Promise<string> {
  const id = `e2e-unit-${uniqueSuffix()}`
  const now = new Date().toISOString()
  const slug = opts.slug ?? `unidade-${id}`.toLowerCase()
  const unitDoc: StoredUnit = {
    id,
    orgId,
    name: opts.name ?? 'Unidade Extra',
    slug,
    address: buildAddress(),
    timezone: 'America/Sao_Paulo',
    agenda: {
      mode: 'appointment',
      businessHours: EMPTY_BUSINESS_HOURS,
      slotMinutes: 15,
      cancellationPolicy: { enabled: false, minNoticeMinutes: 120 },
      confirmationTemplates: { confirmation: '', reminder: '', cancellation: '' },
    },
    archivedAt: opts.archivedAt ?? null,
    fiscal: { kind: 'informal' },
    createdAt: now,
    updatedAt: now,
  }
  await seedUnitDoc(orgId, id, unitDoc)
  const unitPii: UnitPii = { mobile: '5511900000000', email: null }
  await upsertUnitsPii(orgId, id, unitPii)
  return id
}

export async function seedSubscriptionPlan(
  orgId: string,
  opts: {
    name?: string
    priceCents?: number
    includedItemIds?: string[]
    includedCategoryIds?: string[]
    archivedAt?: string | null
  } = {},
): Promise<string> {
  const id = `e2e-plan-${uniqueSuffix()}`
  const now = new Date().toISOString()
  const doc: SubscriptionPlan = {
    id,
    orgId,
    name: opts.name ?? 'Plano Baseline',
    description: null,
    priceCents: opts.priceCents ?? 9000,
    billingCycle: 'monthly',
    includedItemIds: [...(opts.includedItemIds ?? [])],
    includedCategoryIds: [...(opts.includedCategoryIds ?? [])],
    usageLimit: { kind: 'unlimited' },
    active: true,
    archivedAt: opts.archivedAt ?? null,
    createdAt: now,
    updatedAt: now,
  }
  await seedSubscriptionPlanDoc(orgId, doc)
  return id
}

export async function readCatalogItem(
  orgId: string,
  catalogItemId: string,
): Promise<CatalogItem | null> {
  const row = must(
    await adminDb()
      .from('catalog_items')
      .select('*')
      .eq('org_id', orgId)
      .eq('id', catalogItemId)
      .maybeSingle(),
  )
  return row ? catalogItemFromRow(row) : null
}

export async function patchAppointmentSnapshot(
  orgId: string,
  appointmentId: string,
  snapshot: {
    servicePriceCentsSnapshot: number
    commissionSnapshot: { kind: 'percentage' | 'fixed'; value: number } | null
  },
): Promise<void> {
  const rows = must(
    await adminDb()
      .from('appointments')
      .update({
        service_price_cents_snapshot: snapshot.servicePriceCentsSnapshot,
        commission_snapshot: snapshot.commissionSnapshot,
        updated_at: new Date().toISOString(),
      })
      .eq('org_id', orgId)
      .eq('id', appointmentId)
      .select('id'),
  )
  if (rows.length === 0)
    throw new Error(`patchAppointmentSnapshot: appointment ${appointmentId} not found`)
}

export async function readAppointment(
  orgId: string,
  appointmentId: string,
): Promise<Appointment | null> {
  const row = must(
    await adminDb()
      .from('appointments')
      .select('*')
      .eq('org_id', orgId)
      .eq('id', appointmentId)
      .maybeSingle(),
  )
  return row ? appointmentFromRow(row) : null
}

export async function listAppointmentIds(orgId: string): Promise<string[]> {
  const rows = await rowsByOrg('appointments', orgId)
  return rows.map((r) => (typeof r.id === 'string' ? r.id : '')).filter((id) => id !== '')
}

export async function blockExists(orgId: string, blockId: string): Promise<boolean> {
  return rowExists('agenda_blocks', rowRef(orgId, blockId))
}

export async function seedOpenOrder(input: {
  orgId: string
  unitId: string
  customerId: string | null
  attributedUserId: string
  totalCents?: number
  createdAt?: string
}): Promise<string> {
  const id = `e2e-order-${uniqueSuffix()}`
  const now = new Date().toISOString()
  const totalCents = input.totalCents ?? 1000
  const createdAt = input.createdAt ?? now
  const item: OrderItem = {
    id: 'item-1',
    kind: 'service',
    refId: 'svc-1',
    name: 'Corte',
    quantity: 1,
    unitPriceCents: totalCents,
    commission: null,
    attributedUserId: input.attributedUserId,
  }
  const doc: Order = {
    id,
    orgId: input.orgId,
    unitId: input.unitId,
    customerId: input.customerId,
    appointmentId: null,
    status: 'open',
    items: [item],
    discountCents: 0,
    closedAt: null,
    paymentMethod: null,
    subtotalCents: totalCents,
    totalCents,
    createdAt,
    updatedAt: createdAt,
  }
  must(await adminDb().from('orders').insert(orderToRow(doc)))
  return id
}

export async function seedClosedOrder(input: {
  orgId: string
  unitId: string
  customerId: string | null
  attributedUserId: string
  totalCents: number
  closedAt?: string
  paymentMethod?: Order['paymentMethod']
  subtotalCents?: number
  coverage?: OrderCoverage
  subscriptionId?: string | null
}): Promise<string> {
  const id = `e2e-order-${uniqueSuffix()}`
  const now = new Date().toISOString()
  const closedAt = input.closedAt ?? now
  const subtotalCents = input.subtotalCents ?? input.totalCents
  const item: OrderItem = {
    id: 'item-1',
    kind: 'service',
    refId: 'svc-1',
    name: 'Corte',
    quantity: 1,
    unitPriceCents: subtotalCents,
    commission: null,
    attributedUserId: input.attributedUserId,
    ...(input.coverage ? { coverage: input.coverage } : {}),
    ...(input.coverage === 'subscription' ? { subscriptionId: input.subscriptionId ?? null } : {}),
  }
  const doc: Order = {
    id,
    orgId: input.orgId,
    unitId: input.unitId,
    customerId: input.customerId,
    appointmentId: null,
    status: 'closed',
    items: [item],
    discountCents: 0,
    closedAt,
    paymentMethod: input.paymentMethod ?? 'cash',
    subtotalCents,
    totalCents: input.totalCents,
    createdAt: now,
    updatedAt: now,
  }
  must(await adminDb().from('orders').insert(orderToRow(doc)))
  return id
}

export async function seedCommission(input: {
  orgId: string
  attributedUserId: string
  amountCents: number
  liquidationStatus?: 'pendente' | 'pago'
  orderId?: string
  itemName?: string
  attributedMemberName?: string
}): Promise<string> {
  const id = `e2e-commission-${uniqueSuffix()}`
  const now = new Date().toISOString()
  const status = input.liquidationStatus ?? 'pendente'
  const orderId = input.orderId ?? (await firstOrderIdForOrg(input.orgId))
  const doc: Commission = {
    id,
    orgId: input.orgId,
    orderId,
    orderItemId: 'item-1',
    attributedUserId: input.attributedUserId,
    attributedMemberName: input.attributedMemberName ?? 'E2E Profissional',
    itemKind: 'service',
    itemName: input.itemName ?? 'Corte',
    itemTotalCents: input.amountCents * 2,
    commissionKind: 'percentage',
    commissionValue: 50,
    amountCents: input.amountCents,
    liquidationStatus: status,
    paidAt: status === 'pago' ? now : null,
    paymentProof: null,
    createdAt: now,
  }
  must(await adminDb().from('commissions').insert(commissionToRow(doc)))
  return id
}

export type SeedBlockInput =
  | {
      kind: 'recurring'
      orgId: string
      unitId: string
      memberOperationId?: string | null
      weekday: 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'
      open: string
      close: string
      reason: string
    }
  | {
      kind: 'one_off'
      orgId: string
      unitId: string
      memberOperationId?: string | null
      startAt: string
      endAt: string
      reason: string
    }

export async function seedBlock(input: SeedBlockInput): Promise<string> {
  const id = `e2e-block-${uniqueSuffix()}`
  const now = new Date().toISOString()
  const base = {
    id,
    orgId: input.orgId,
    unitId: input.unitId,
    memberOperationId: input.memberOperationId ?? null,
    reason: input.reason,
    createdAt: now,
    updatedAt: now,
  }
  const doc: AgendaBlock =
    input.kind === 'recurring'
      ? {
          ...base,
          kind: 'recurring',
          weekday: input.weekday,
          open: input.open,
          close: input.close,
          startAt: null,
          endAt: null,
        }
      : {
          ...base,
          kind: 'one_off',
          weekday: null,
          open: null,
          close: null,
          startAt: input.startAt,
          endAt: input.endAt,
        }
  await seedAgendaBlockDoc(input.orgId, doc)
  return id
}

export async function seedAuthUser(
  opts: { email?: string; password?: string; completionCompleted?: boolean } = {},
): Promise<{ uid: string; email: string; password: string }> {
  const password = opts.password ?? 'E2E12345!'
  const email = opts.email ?? `e2e+${uniqueSuffix()}@example.com`
  const uid = await createE2EIdentity(email, password)

  const completionCompleted = opts.completionCompleted ?? true
  const now = new Date().toISOString()
  await putUserDoc(
    buildUser(uid, now, {
      email,
      displayName: 'E2E Invitee',
      emailVerified: true,
      mobile: completionCompleted ? uniqueWhatsapp() : null,
      birthDate: completionCompleted ? '1990-01-01' : null,
      completionCompleted,
      claimedAt: now,
    }),
  )

  return { uid, email, password }
}

export type SeedInviteInput = {
  orgId: string
  mobile: string
  role: 'manager' | 'member_operator' | 'receptionist'
  invitedBy: string
  expiresAt?: string
  status?: 'pending' | 'accepted' | 'revoked' | 'expired'
}

export async function seedInvite(
  input: SeedInviteInput,
): Promise<{ inviteId: string; rawToken: string }> {
  const inviteId = `e2e-invite-${uniqueSuffix()}`
  const rawToken = randomBytes(32).toString('base64url')
  const tokenHash = createHash('sha256').update(rawToken).digest('hex')
  const now = new Date().toISOString()
  const expiresAt = input.expiresAt ?? new Date(Date.now() + 48 * 60 * 60 * 1000).toISOString()
  const status = input.status ?? 'pending'
  const accepted = status === 'accepted'
  const inviteDoc: StoredInvite = {
    id: inviteId,
    orgId: input.orgId,
    role: input.role,
    tokenHash,
    expiresAt,
    status,
    invitedBy: input.invitedBy,
    acceptedByUid: accepted ? `e2e-accepted-${uniqueSuffix()}` : null,
    acceptedAt: accepted ? now : null,
    createdAt: now,
    updatedAt: now,
  }
  await seedInviteDoc(input.orgId, inviteDoc, input.mobile)
  return { inviteId, rawToken }
}

export async function readInviteStatus(orgId: string, inviteId: string): Promise<string | null> {
  return (await readInvite(orgId, inviteId))?.status ?? null
}

export async function readInvite(
  orgId: string,
  inviteId: string,
): Promise<{ status: string; acceptedByUid: string | null; acceptedAt: string | null } | null> {
  const row = must(
    await adminDb()
      .from('invites')
      .select('status, accepted_by_uid, accepted_at')
      .eq('org_id', orgId)
      .eq('id', inviteId)
      .maybeSingle(),
  )
  if (!row) return null
  return {
    status: row.status,
    acceptedByUid: row.accepted_by_uid,
    acceptedAt: row.accepted_at == null ? null : new Date(row.accepted_at).toISOString(),
  }
}

export type ReadMembershipResult = {
  orgId: string
  role: string
  status: string
  accessUnitIds: string[] | null
  permissions: Record<string, boolean> | null
}

export async function readMembership(membershipId: string): Promise<ReadMembershipResult | null> {
  const row = must(
    await adminDb().from('memberships').select('*').eq('id', membershipId).maybeSingle(),
  )
  if (!row) return null
  const doc = membershipFromRow(row)
  return {
    orgId: doc.orgId,
    role: doc.role,
    status: doc.status,
    accessUnitIds: doc.accessUnitIds,
    permissions: doc.permissions,
  }
}

export async function readUser(uid: string): Promise<User | null> {
  const row = must(await adminDb().from('users').select('*').eq('uid', uid).maybeSingle())
  return row ? userFromRow(row) : null
}

export async function putUserRow(user: User): Promise<void> {
  await putUserDoc(user)
}

export async function signInAndAttachSession(
  context: BrowserContext,
  email: string,
  password = 'E2E12345!',
  appUrl: string = appBaseUrl(),
): Promise<void> {
  const res = await fetch(`${appUrl}/api/e2e-signin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  if (!res.ok) throw new Error(`e2e sign-in failed for ${email}: ${res.status} ${await res.text()}`)
  const cookies = res.headers.getSetCookie().map((header) => {
    const [pair = ''] = header.split(';')
    const eq = pair.indexOf('=')
    return { name: pair.slice(0, eq).trim(), value: pair.slice(eq + 1).trim() }
  })
  if (cookies.length === 0) throw new Error(`e2e sign-in for ${email} set no session cookie`)
  await context.addCookies(
    cookies.map((c) => ({ ...c, url: appUrl, httpOnly: false, sameSite: 'Lax' as const })),
  )
}

export const ACTIVE_UNIT_COOKIE = 'activeUnitId'

export async function setActiveUnitCookie(
  context: BrowserContext,
  unitId: string,
  appUrl = 'http://127.0.0.1:3005',
): Promise<void> {
  const url = new URL(appUrl)
  await context.addCookies([
    {
      name: ACTIVE_UNIT_COOKIE,
      value: unitId,
      domain: url.hostname,
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ])
}

export async function enterUnitsAfterCreate(page: Page): Promise<void> {
  await page.waitForURL(/\/(organizations|units|select-unit|agenda|dashboard)(#.*)?$/, {
    timeout: 10000,
  })
  await page.goto('/orders#settings/units')
  await expect(
    page
      .getByRole('dialog')
      .getByRole('region', { name: 'Unidade' })
      .or(page.getByText('Escolha a unidade')),
  ).toBeVisible()
  if (/\/select-unit$/.test(new URL(page.url()).pathname)) {
    const unitId = await page
      .getByRole('button', { name: /Unidade/ })
      .first()
      .getAttribute('value')
    if (unitId) await setActiveUnitCookie(page.context(), unitId, page.url())
    await page.goto('/orders#settings/units')
  }
  await expect(page).toHaveURL(/#settings\/units$/)
  await expect(page.getByRole('dialog').getByRole('region', { name: 'Unidade' })).toBeVisible()
}

export async function seedProductBase(opts: {
  gtin14: string
  name?: string
  brand?: string | null
  source?: 'official' | 'external' | 'org-contributed'
}): Promise<void> {
  await new SupabaseProductSource(adminDb()).upsert({
    gtin14: opts.gtin14,
    name: opts.name ?? 'Produto Semeado',
    brand: opts.brand ?? null,
    source: opts.source ?? 'official',
  })
}

export async function readProductBase(
  gtin14: string,
): Promise<{ name: string; source: string } | null> {
  const row = await new SupabaseProductSource(adminDb()).findByGtin14(gtin14)
  return row === null ? null : { name: row.name, source: row.source }
}

export async function deleteProductBaseForWorker(gtins: readonly string[]): Promise<void> {
  if (gtins.length === 0) return
  const db = adminDb()
  must(
    await db
      .from('products')
      .delete()
      .in('gtin14', [...gtins]),
  )
  must(
    await db
      .from('product_enrichment_queue')
      .delete()
      .in('gtin14', [...gtins]),
  )
}

export async function isQueuedForEnrichment(gtin14: string): Promise<boolean> {
  const row = must(
    await adminDb()
      .from('product_enrichment_queue')
      .select('gtin14')
      .eq('gtin14', gtin14)
      .maybeSingle(),
  )
  return row !== null
}

async function memberIdOf(orgId: string, memberOperationId: string | null): Promise<string | null> {
  if (memberOperationId === null) return null
  const row = must(
    await adminDb()
      .from('member_operations')
      .select('member_id')
      .eq('org_id', orgId)
      .eq('id', memberOperationId)
      .maybeSingle(),
  )
  return row?.member_id ?? null
}

async function existingUnitIds(orgId: string, unitIds: readonly string[]): Promise<string[]> {
  if (unitIds.length === 0) return []
  const rows = must(
    await adminDb()
      .from('units')
      .select('id')
      .eq('org_id', orgId)
      .in('id', [...unitIds]),
  )
  const found = new Set(rows.map((row) => row.id))
  return unitIds.filter((id) => found.has(id))
}

const PLACEHOLDER_UNIT_ID = 'e2e-default-unit'

async function orgUnitIds(orgId: string): Promise<string[]> {
  const rows = must(await adminDb().from('units').select('id').eq('org_id', orgId))
  return rows.map((row) => row.id)
}

async function seedCatalogItemDoc(orgId: string, _id: string, seeded: CatalogItem): Promise<void> {
  const db = adminDb()
  const orgUnits = seeded.unitIds.includes(PLACEHOLDER_UNIT_ID) ? await orgUnitIds(orgId) : []
  const doc: CatalogItem = orgUnits.length > 0 ? { ...seeded, unitIds: orgUnits } : seeded
  must(await db.from('catalog_items').insert(catalogItemToRow(doc)))
  const linked = new Set(await existingUnitIds(orgId, doc.unitIds))
  const rows = catalogItemUnitRows(doc).filter((row) => linked.has(row.unit_id))
  if (rows.length > 0) must(await db.from('catalog_item_units').insert(rows))
}

async function putUserDoc(user: User): Promise<void> {
  must(await adminDb().from('users').upsert(userToRow(user), { onConflict: 'uid' }))
}

async function seedOrgDoc(_orgId: string, doc: StoredOrg): Promise<void> {
  must(await adminDb().from('orgs').insert(orgToRow(doc)))
}

async function seedUnitDoc(_orgId: string, _unitId: string, doc: StoredUnit): Promise<void> {
  must(await adminDb().from('units').insert(unitToRow(doc)))
}

async function upsertUnitsPii(orgId: string, unitId: string, pii: UnitPii): Promise<void> {
  must(await adminDb().from('units').update(unitPiiToRow(pii)).eq('org_id', orgId).eq('id', unitId))
}

async function ensureUserRow(uid: string): Promise<void> {
  const now = new Date().toISOString()
  must(
    await adminDb().from('users').upsert(
      {
        uid,
        email: null,
        display_name: null,
        email_verified: false,
        completion_completed: false,
        created_at: now,
        updated_at: now,
      },
      { onConflict: 'uid', ignoreDuplicates: true },
    ),
  )
}

async function alignOrgOwner(membership: Membership): Promise<void> {
  const org = must(
    await adminDb().from('orgs').select('owner_user_id').eq('org_id', membership.orgId).single(),
  )
  const isOwner = org.owner_user_id === membership.userId
  if (membership.role === 'owner' && !isOwner) {
    must(
      await adminDb()
        .from('orgs')
        .update({ owner_user_id: membership.userId })
        .eq('org_id', membership.orgId),
    )
  } else if (membership.role !== 'owner' && isOwner) {
    const successor = `e2e-owner-${uniqueSuffix()}`
    await ensureUserRow(successor)
    must(
      await adminDb()
        .from('orgs')
        .update({ owner_user_id: successor })
        .eq('org_id', membership.orgId),
    )
  }
}

async function seedMembershipDoc(membership: Membership): Promise<void> {
  await ensureUserRow(membership.userId)
  await alignOrgOwner(membership)
  must(await adminDb().from('memberships').insert(membershipToRow(membership)))
}

async function writeMembership(membership: Membership): Promise<void> {
  await alignOrgOwner(membership)
  must(
    await adminDb()
      .from('memberships')
      .update({ ...membershipToRow(membership), updated_at: new Date().toISOString() })
      .eq('org_id', membership.orgId)
      .eq('id', membership.id),
  )
}

async function seedMemberOperationDoc(_orgId: string, doc: StoredMemberOperation): Promise<void> {
  const db = adminDb()
  await ensureUserRow(doc.userId)
  must(await db.from('member_operations').insert(memberOperationToRow(doc)))
  const units = memberOperationUnitRows(doc)
  if (units.length > 0) must(await db.from('member_operation_units').insert(units))
  const services = memberOperationServiceRows(doc)
  if (services.length > 0) must(await db.from('member_operation_services').insert(services))
}

async function seedCustomerDoc(_orgId: string, doc: StoredCustomer): Promise<void> {
  if (doc.userId) await ensureUserRow(doc.userId)
  must(await adminDb().from('customers').insert(customerToRow(doc)))
}

async function seedInviteDoc(_orgId: string, doc: StoredInvite, mobile: string): Promise<void> {
  must(await adminDb().from('invites').insert(inviteToRow(doc, mobile)))
}

async function seedCategoryDoc(_orgId: string, doc: Category): Promise<void> {
  must(await adminDb().from('categories').insert(categoryToRow(doc)))
}

async function seedSubscriptionPlanDoc(_orgId: string, doc: SubscriptionPlan): Promise<void> {
  const db = adminDb()
  must(await db.from('subscription_plans').insert(subscriptionPlanToRow(doc)))
  const items = subscriptionPlanIncludedItemRows(doc)
  if (items.length > 0) must(await db.from('plan_included_items').insert(items))
  const categories = subscriptionPlanIncludedCategoryRows(doc)
  if (categories.length > 0) must(await db.from('plan_included_categories').insert(categories))
  const allowlist = subscriptionPlanUnitAllowlistRows(doc)
  if (allowlist.length > 0) must(await db.from('plan_unit_allowlist').insert(allowlist))
}

async function seedAgendaBlockDoc(orgId: string, doc: AgendaBlock): Promise<void> {
  const memberId = await memberIdOf(orgId, doc.memberOperationId)
  must(
    await adminDb()
      .from('agenda_blocks')
      .insert({ ...agendaBlockToRow(doc), member_id: memberId }),
  )
}

async function seedGoalDoc(_orgId: string, doc: Goal): Promise<void> {
  must(await adminDb().from('goals').insert(goalToRow(doc)))
}

export async function readRow(
  table: TableName,
  ref: RowRef,
): Promise<Record<string, unknown> | null> {
  const rows = await selectRows(table, { org_id: ref.orgId, id: ref.id })
  return rows[0] ?? null
}

export async function rowExists(table: TableName, ref: RowRef): Promise<boolean> {
  return (await readRow(table, ref)) !== null
}

export function timestamptzToIso(value: unknown): string | null {
  if (value == null) return null
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'string') return new Date(value).toISOString()
  throw new TypeError(`timestamptzToIso: unexpected cell type ${typeof value}`)
}

export async function rowsWhere(
  table: TableName,
  whereColumn: string,
  value: string | number | boolean | null,
): Promise<Record<string, unknown>[]> {
  return selectRows(table, { [whereColumn]: value })
}

export async function rowsByOrg(
  table: TableName,
  orgId: string,
): Promise<Record<string, unknown>[]> {
  return selectRows(table, { org_id: orgId })
}

export async function readCatalogItemByNameForAssert(
  orgId: string,
  name: string,
): Promise<{ name: string; categoryId: string | null; gtin14: string | null } | null> {
  const row = must(
    await adminDb()
      .from('catalog_items')
      .select('name, category_id, gtin14')
      .eq('org_id', orgId)
      .eq('name', name)
      .maybeSingle(),
  )
  return row ? { name: row.name, categoryId: row.category_id, gtin14: row.gtin14 } : null
}

export async function patchUser(
  uid: string,
  patch: TablesUpdate<'users'>,
  updatedAt: string,
): Promise<boolean> {
  const rows = must(
    await adminDb()
      .from('users')
      .update({ ...patch, updated_at: updatedAt })
      .eq('uid', uid)
      .select('uid'),
  )
  return rows.length > 0
}
