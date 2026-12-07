import { loadCustomerDetail } from '@/features/customers/adapters/load-customer-detail'
import { CustomerDetail } from '@/features/customers/ui/CustomerDetail'
import { connection } from 'next/server'

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await connection()
  const { id } = await params
  const { customer, profile } = await loadCustomerDetail(id)
  return <CustomerDetail customer={customer} profile={profile} />
}
