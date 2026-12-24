import { loadCustomersPage } from '@/features/customers/adapters/load-customers'
import { CustomersList } from '@/features/customers/ui/CustomersList'
import { Main } from '@cbrl/design'
import { connection } from 'next/server'

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>
}) {
  await connection()
  const { customers, page, pageCount, searchQuery, canDelete, state } = await loadCustomersPage(
    await searchParams,
  )

  return (
    <Main width="default">
      <CustomersList
        customers={customers}
        page={page}
        pageCount={pageCount}
        searchQuery={searchQuery}
        canDelete={canDelete}
        isFiltered={state === 'filtered-empty'}
      />
    </Main>
  )
}
