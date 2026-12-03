import 'server-only'

import type { Attribution } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import type { CustomerClaim } from '@/shared/invite/client-invite'
import { ensureSelfSignupCustomer } from '@/shared/org/customer-upsert'
import { getOrgBySlug } from '@/shared/org/org'
import { logger } from '@cbrl/log'

export type CustomerClaimOutcome =
  'claimed' | 'already_linked' | 'invalid' | 'expired' | 'mobile_owned_by_other'

/** @remarks
 * Links the session user to the establishment that invited them: folds the
 * customer row the front desk registered into the account (`claim_customer_invite`)
 * when the invite carries a claim, and otherwise joins the org as a customer.
 * Never throws: a failed link must not block the visitor's sign-in.
 */
export async function linkInvitedCustomer(input: {
  uid: string
  orgSlug: string
  claim: CustomerClaim | null
  attribution: Attribution | null
  joinWithoutClaim: boolean
}): Promise<CustomerClaimOutcome | null> {
  try {
    const org = await getOrgBySlug(input.orgSlug)
    if (!org) return null
    let outcome: CustomerClaimOutcome | null = null
    if (input.claim) {
      const db = await sessionDb()
      const rows = must(
        await db.rpc('claim_customer_invite', {
          p_org_id: org.id,
          p_customer_id: input.claim.customerId,
          p_token: input.claim.token,
        }),
      )
      outcome = toOutcome(rows[0]?.outcome)
      if (outcome !== 'claimed' && outcome !== 'already_linked') {
        logger.warn('customer invite claim refused', { scope: 'linkInvitedCustomer', outcome })
      }
    }
    if (input.joinWithoutClaim) {
      await ensureSelfSignupCustomer(org.id, input.uid, input.attribution)
    }
    return outcome
  } catch (err) {
    logger.error('customer invite link failed', { scope: 'linkInvitedCustomer', err })
    return null
  }
}

function toOutcome(value: string | undefined): CustomerClaimOutcome {
  switch (value) {
    case 'claimed':
    case 'already_linked':
    case 'expired':
    case 'mobile_owned_by_other':
      return value
    default:
      return 'invalid'
  }
}
