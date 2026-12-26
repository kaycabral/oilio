import type { StoredCustomer } from '@/domain/types/customer'
import type { StoredInvite } from '@/domain/types/invite'
import type { StoredMemberOperation } from '@/domain/types/member-operation'
import { defaultPermissionsForRole, type Membership } from '@/domain/types/membership'
import { DEFAULT_ORG_BRANDING, type StoredOrg } from '@/domain/types/org'
import type { StoredOrgBilling } from '@/domain/types/org-billing'
import { EMPTY_ADDRESS, type StoredUnit } from '@/domain/types/unit'
import type { User } from '@/domain/types/user'
import type { Tables } from '@/shared/db/database.types'
import { customerFromRow, customerToRow } from '@/shared/db/mappers/customer'
import { inviteFromRow, inviteToRow, storedInviteFromRow } from '@/shared/db/mappers/invite'
import {
  memberOperationFromRow,
  memberOperationServiceRows,
  memberOperationTaxIdentityFromRow,
  memberOperationToRow,
  memberOperationUnitRows,
} from '@/shared/db/mappers/member-operation'
import { membershipFromRow, membershipToRow } from '@/shared/db/mappers/membership'
import { orgFromRow, orgToRow, storedOrgFromRow } from '@/shared/db/mappers/org'
import { orgBillingFromRow, orgBillingToRow } from '@/shared/db/mappers/org-billing'
import {
  storedUnitFromRow,
  unitFromRow,
  unitPiiToRow,
  unitTaxIdentityFromRow,
  unitTaxIdentityToRow,
  unitToRow,
} from '@/shared/db/mappers/unit'
import { userFromRow, userToRow } from '@/shared/db/mappers/user'
import { describe, expect, it } from 'vitest'

const AT = '2026-06-01T00:00:00.000Z'

const BILLING_DEFAULTS = {
  billing_cycle: null,
  cancel_at_period_end: false,
  payment_due_since: null,
  current_period_end: null,
  stripe_customer_id: null,
  stripe_subscription_id: null,
  unit_quantity: 1,
}

const USER_DEFAULTS = {
  address: null,
  anonymized_at: null,
  avatar_url: null,
  bio: null,
  birth_date: null,
  claimed_at: null,
  current_org_id: null,
  display_name: null,
  email: null,
  last_unit_ids: {},
  mobile: null,
  privacy_accepted_at: null,
  privacy_version: null,
  specialties: null,
  tax_identity: null,
  terms_accepted_at: null,
  terms_version: null,
}

describe('org mapper', () => {
  const org: StoredOrg = {
    id: 'org-1',
    name: 'Barbearia',
    slug: 'barbearia',
    vertical: 'barbershop',
    website: null,
    ownerUserId: 'owner-1',
    branding: { ...DEFAULT_ORG_BRANDING },
    createdAt: AT,
    updatedAt: AT,
  }

  it('writes org_id = id', () => {
    const row = orgToRow(org)
    expect(row.org_id).toBe('org-1')
    expect(row.id).toBe('org-1')
  })

  it('round-trips and drops a null website', () => {
    const back = storedOrgFromRow({
      ...orgToRow(org),
      updated_at: org.updatedAt,
      website: null,
      erased_at: null,
    })
    expect(back).toMatchObject({ id: 'org-1', name: 'Barbearia', vertical: 'barbershop' })
    expect('website' in back).toBe(false)
  })

  it('keeps a present website and normalizes branding', () => {
    const row = orgToRow({ ...org, website: 'https://x.com' })
    expect(
      orgFromRow({ ...row, updated_at: org.updatedAt, website: 'https://x.com', erased_at: null })
        .website,
    ).toBe('https://x.com')
    expect(
      orgFromRow({ ...row, updated_at: org.updatedAt, website: null, erased_at: null }).branding,
    ).toEqual(DEFAULT_ORG_BRANDING)
  })
})

describe('membership mapper', () => {
  const membership: Membership = {
    id: 'org-1_user-1',
    orgId: 'org-1',
    userId: 'user-1',
    accessKind: 'member_operator',
    status: 'active',
    invitedBy: null,
    joinedAt: AT,
    updatedAt: AT,
    accessUnitIds: ['unit-1'],
    permissions: defaultPermissionsForRole('member_operator'),
  }

  it('round-trips role and unit scope', () => {
    expect(
      membershipFromRow({
        invited_by: null,
        access_unit_ids: null,
        role_id: null,
        role: null,
        ...membershipToRow(membership),
        updated_at: membership.updatedAt,
      }),
    ).toEqual(membership)
  })

  it('preserves a null unit scope', () => {
    const owner: Membership = {
      ...membership,
      accessKind: 'owner',
      accessUnitIds: null,
      permissions: defaultPermissionsForRole('owner'),
    }
    expect(
      membershipFromRow({
        invited_by: null,
        access_unit_ids: null,
        role_id: null,
        role: null,
        ...membershipToRow(owner),
        updated_at: owner.updatedAt,
      }).accessUnitIds,
    ).toBeNull()
  })
})

describe('unit mapper', () => {
  const unit: StoredUnit = {
    id: 'unit-1',
    orgId: 'org-1',
    name: 'Centro',
    slug: 'centro',
    address: {
      ...EMPTY_ADDRESS,
      postalCode: '01001000',
      state: 'SP',
      city: 'São Paulo',
      neighborhood: 'Centro',
      street: 'Praça da Sé',
    },
    timezone: 'America/Sao_Paulo',
    agenda: {
      mode: 'fixed',
      businessHours: {
        monday: null,
        tuesday: null,
        wednesday: null,
        thursday: null,
        friday: null,
        saturday: null,
        sunday: null,
      },
    },
    archivedAt: null,
    fiscal: { kind: 'informal' },
    createdAt: AT,
    updatedAt: AT,
  }

  function row(): Tables<'units'> {
    return {
      mobile: '5511912345678',
      email: null,
      tax_identity: null,
      google_review_url: null,
      public_visible: null,
      archived_at: null,
      normal_regime: null,
      ...unitToRow(unit),
      updated_at: unit.updatedAt,
    }
  }

  it('lifts the agenda/fiscal discriminants to columns', () => {
    const r = unitToRow(unit)
    expect(r.agenda_mode).toBe('fixed')
    expect(r.fiscal_kind).toBe('informal')
    expect(r.public_visible).toBe(false)
  })

  it('round-trips the stored unit and merges the PII columns', () => {
    expect(storedUnitFromRow(row())).toEqual(unit)
    expect(unitFromRow(row())).toMatchObject({ mobile: '5511912345678', email: null })
    expect(unitFromRow({ ...row(), mobile: null }).mobile).toBe('')
  })

  it('maps PII and tax identity columns', () => {
    expect(unitPiiToRow({ mobile: '', email: 'a@b.c' })).toEqual({ mobile: null, email: 'a@b.c' })
    expect(unitTaxIdentityToRow(null)).toEqual({ tax_identity: null })
    expect(unitTaxIdentityFromRow({ tax_identity: null })).toBeNull()
  })
})

describe('org billing mapper', () => {
  const billing: StoredOrgBilling = {
    id: 'org-1',
    orgId: 'org-1',
    tier: 'pro',
    status: 'active',
    billingCycle: 'monthly',
    unitQuantity: 2,
    stripeCustomerId: 'cus_1',
    stripeSubscriptionId: 'sub_1',
    currentPeriodEnd: AT,
    cancelAtPeriodEnd: false,
    paymentDueSince: null,
    createdAt: AT,
    updatedAt: AT,
  }

  it('round-trips', () => {
    expect(
      orgBillingFromRow({
        ...BILLING_DEFAULTS,
        ...orgBillingToRow(billing),
        updated_at: billing.updatedAt,
      }),
    ).toEqual(billing)
  })
})

describe('user mapper', () => {
  const user: User = {
    uid: 'u1',
    email: 'a@b.c',
    displayName: 'Ana',
    avatarUrl: null,
    emailVerified: true,
    currentOrgId: 'org-1',
    mobile: null,
    birthDate: null,
    taxIdentity: null,
    bio: null,
    specialties: null,
    completionCompleted: false,
    claimedAt: AT,
    termsAcceptedAt: null,
    termsVersion: null,
    privacyAcceptedAt: null,
    privacyVersion: null,
    anonymizedAt: null,
    createdAt: AT,
    updatedAt: AT,
  }

  it('round-trips', () => {
    expect(
      userFromRow({ ...USER_DEFAULTS, ...userToRow(user), updated_at: user.updatedAt }),
    ).toEqual(user)
  })
})

describe('customer mapper', () => {
  const customer: StoredCustomer = {
    id: 'c1',
    orgId: 'org-1',
    userId: 'u1',
    archivedAt: null,
    deactivatedAt: null,
    acquisition: null,
    createdAt: AT,
    updatedAt: AT,
  }

  it('round-trips', () => {
    expect(
      customerFromRow({
        acquisition: null,
        archived_at: null,
        deactivated_at: null,
        home_unit_id: null,
        claim_token_hash: null,
        claim_expires_at: null,
        ...customerToRow(customer),
        updated_at: customer.updatedAt,
      }),
    ).toEqual(customer)
  })
})

describe('invite mapper', () => {
  const invite: StoredInvite = {
    id: 'i1',
    orgId: 'org-1',
    accessKind: 'member_operator',
    tokenHash: 'hash',
    expiresAt: AT,
    status: 'pending',
    invitedBy: 'owner-1',
    acceptedByUid: null,
    acceptedAt: null,
    createdAt: AT,
    updatedAt: AT,
  }

  it('round-trips and carries the mobile column', () => {
    const row: Tables<'invites'> = {
      accepted_at: null,
      accepted_by_uid: null,
      mobile: null,
      invitee_name: null,
      role_id: null,
      role: null,
      unit_id: null,
      ...inviteToRow(invite, '5511912345678'),
      updated_at: invite.updatedAt,
    }
    expect(storedInviteFromRow(row)).toEqual(invite)
    expect(inviteFromRow(row).mobile).toBe('5511912345678')
    expect(inviteFromRow({ ...row, mobile: null }).mobile).toBe('')
  })
})

describe('member operation mapper', () => {
  const op: StoredMemberOperation = {
    id: 'mo1',
    orgId: 'org-1',
    userId: 'u1',
    defaultCommission: null,
    unitIds: ['unit-1', 'unit-2'],
    catalogServiceIds: ['svc-1'],
    createdAt: AT,
    updatedAt: AT,
  }

  it('round-trips and derives member_id', () => {
    const row = {
      tax_identity: null,
      default_commission: null,
      ...memberOperationToRow(op),
      updated_at: op.updatedAt,
    }
    expect(row.member_id).toBe('org-1_u1')
    expect(memberOperationFromRow(row)).toEqual(op)
    expect(memberOperationTaxIdentityFromRow(row)).toBeNull()
  })

  it('builds one join row per unit and service', () => {
    expect(memberOperationUnitRows(op).map((r) => r.unit_id)).toEqual(['unit-1', 'unit-2'])
    expect(memberOperationServiceRows(op)).toEqual([
      { org_id: 'org-1', member_operation_id: 'mo1', service_id: 'svc-1' },
    ])
  })
})
