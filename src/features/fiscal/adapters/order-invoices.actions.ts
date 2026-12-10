'use server'

import { issueNfce } from '@/features/fiscal/adapters/nfce.actions'
import { issueNfse } from '@/features/fiscal/adapters/nfse.actions'
import { combineInvoiceResults, type InvoiceResult } from '@/features/fiscal/core/order-invoices'
import { formString } from '@/shared/form-data'
import { requireCan } from '@/shared/org/membership'

export async function issueOrderInvoices(formData: FormData): Promise<InvoiceResult> {
  const r = await requireCan('canCharge')
  if (!r.ok) return r
  const taxId = formString(formData, 'taxId')
  formData.set('buyerTaxId', taxId)
  formData.set('customerTaxId', taxId)
  const [nfce, nfse] = await Promise.all([
    formData.get('nfce') === 'on' ? issueNfce(formData) : Promise.resolve(null),
    formData.get('nfse') === 'on' ? issueNfse(formData) : Promise.resolve(null),
  ])
  return combineInvoiceResults({ nfce, nfse })
}
