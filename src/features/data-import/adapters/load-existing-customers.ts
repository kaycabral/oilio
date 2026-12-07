import 'server-only'

import { sessionDb } from '@/shared/db/client'
import { chunkIds, must } from '@/shared/db/query'
import { z } from 'zod'

import type { ExistingCustomer } from '../core/customer-import-plan'

const TaxIdentityJson = z.object({ taxId: z.string() }).loose()

export async function loadExistingCustomers(orgId: string): Promise<ExistingCustomer[]> {
  const db = await sessionDb()
  const customers = must(
    await db.from('customers').select('id, user_id').eq('org_id', orgId).is('deactivated_at', null),
  )
  const userIds = customers.map((c) => c.user_id)
  const pages = await Promise.all(
    chunkIds(userIds).map(async (ids) =>
      must(
        await db
          .from('users')
          .select('uid, display_name, mobile, email, birth_date, tax_identity, address, claimed_at')
          .in('uid', ids),
      ),
    ),
  )
  const users = pages.flat()
  const links = must(
    await db
      .from('import_links')
      .select('external_id, local_id')
      .eq('org_id', orgId)
      .eq('source', 'cashbarber')
      .eq('entity', 'customers'),
  )

  const userById = new Map(users.map((u) => [u.uid, u]))
  const externalByCustomer = new Map(links.map((l) => [l.local_id, l.external_id]))

  return customers.map((customer) => {
    const user = userById.get(customer.user_id)
    const tax = TaxIdentityJson.safeParse(user?.tax_identity ?? null)
    return {
      customerId: customer.id,
      claimed: user?.claimed_at != null,
      name: user?.display_name ?? null,
      mobile: user?.mobile ?? null,
      email: user?.email?.toLowerCase() ?? null,
      birthDate: user?.birth_date ?? null,
      taxId: tax.success ? tax.data.taxId : null,
      hasAddress: user?.address != null,
      externalId: externalByCustomer.get(customer.id) ?? null,
    }
  })
}
