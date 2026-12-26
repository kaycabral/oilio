'use server'

import { slugify } from '@/domain'
import { parseOrgForm } from '@/features/onboarding/core/org-form'
import { getSessionUser } from '@/shared/auth/session'
import { sessionDb } from '@/shared/db/client'
import { getOrgBilling } from '@/shared/org/billing-read'
import { getUserMemberships } from '@/shared/org/membership'
import { logger } from '@cbrl/log'

export type CreateOrgResult = { ok: true; orgId: string } | { ok: false; error: string }

const SECOND_ORG_DENIED =
  'O plano Grátis permite 1 negócio. Faça upgrade de um negócio para o Pro para criar outro.'

const GENERIC_ERROR = 'Não foi possível concluir a criação da conta. Tente de novo.'

async function secondOrgDenied(userId: string): Promise<string | null> {
  const ownerOrgIds = (await getUserMemberships(userId))
    .filter((m) => m.accessKind === 'owner')
    .map((m) => m.orgId)
  if (ownerOrgIds.length === 0) return null
  const billings = await Promise.all(ownerOrgIds.map((id) => getOrgBilling(id)))
  return billings.some((b) => b.tier !== 'free') ? null : SECOND_ORG_DENIED
}

function messageOf(error: { message: string }): string {
  if (error.message === 'second_org_requires_paid_plan') return SECOND_ORG_DENIED
  if (error.message === 'slug_unavailable') {
    return 'Could not generate a unique slug from the company name'
  }
  return GENERIC_ERROR
}

/** @remarks
 * Creates the org and the caller's owner membership through `create_org`,
 * which also enforces the one-free-org rule and picks a free slug, atomically.
 */
export async function createOrg(formData: FormData): Promise<CreateOrgResult> {
  const session = await getSessionUser()
  if (!session) return { ok: false, error: 'Not signed in' }
  if (!session.emailVerified) return { ok: false, error: 'Email not verified' }

  const fastDenial = await secondOrgDenied(session.uid)
  if (fastDenial) return { ok: false, error: fastDenial }

  const parsed = parseOrgForm(formData)
  if (typeof parsed === 'string') return { ok: false, error: parsed }
  const { name, vertical } = parsed

  const db = await sessionDb()
  const { data, error } = await db.rpc('create_org', {
    p_name: name,
    p_slug: slugify(name) || 'empresa',
    p_vertical: vertical,
  })
  if (error) {
    logger.warn('create org failed', { scope: 'createOrg', code: error.code })
    return { ok: false, error: messageOf(error) }
  }
  return { ok: true, orgId: data }
}
