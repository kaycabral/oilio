import 'server-only'

import { Address, type Customer, TaxIdentity } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { getCustomerById } from '@/shared/org/customer-read'
import { requireCapabilityPage } from '@/shared/org/membership'
import { notFound } from 'next/navigation'

import type { CustomerProfile } from '../core/customer-profile'

export type CustomerDetailData = {
  customer: Customer
  profile: CustomerProfile
}

export async function loadCustomerDetail(customerId: string): Promise<CustomerDetailData> {
  const ctx = await requireCapabilityPage('canManageCustomers')
  const customer = await getCustomerById(ctx.membership.orgId, customerId)
  if (!customer || customer.deactivatedAt !== null) notFound()

  const db = await sessionDb()
  const user = must(
    await db
      .from('users')
      .select('email, tax_identity, address')
      .eq('uid', customer.userId)
      .maybeSingle(),
  )
  const tax = TaxIdentity.safeParse(user?.tax_identity ?? null)
  const address = Address.safeParse(user?.address ?? null)

  return {
    customer,
    profile: {
      email: user?.email ?? null,
      taxId: tax.success && tax.data.kind === 'individual' ? tax.data.taxId : null,
      address: address.success ? address.data : null,
    },
  }
}
