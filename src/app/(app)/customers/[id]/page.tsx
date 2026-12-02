import { Breadcrumbs } from '@/components/breadcrumbs'
import { loadCustomerForView } from '@/features/customers/adapters/load-customers'
import { CustomerDetail } from '@/features/customers/ui/CustomerDetail'
import { Main, Typography } from '@cbrl/design'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await connection()
  const { id } = await params
  const customer = await loadCustomerForView(id)
  if (!customer) notFound()

  return (
    <Main width="narrow">
      <Breadcrumbs
        crumbs={[
          { label: 'Clientes', href: '/customers' },
          { label: customer.name, href: null },
        ]}
      />
      <Typography variant="pageTitle">{customer.name}</Typography>
      <CustomerDetail customer={customer} />
    </Main>
  )
}
