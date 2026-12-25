import { loadCustomersPage } from '@/features/customers/adapters/load-customers'
import { CustomersList } from '@/features/customers/ui/CustomersList'
import { Main } from '@cbrl/design'
import { connection } from 'next/server'

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; missing?: string }>
}) {
  await connection()
  const { customers, page, pageCount, searchQuery, gapFilter, gapCounts, canDelete, state } =
    await loadCustomersPage(await searchParams)

  return (
    <Main width="default">
      <CustomersList
        customers={customers}
        page={page}
        pageCount={pageCount}
        searchQuery={searchQuery}
        gapFilter={gapFilter}
        gapCounts={gapCounts}
        canDelete={canDelete}
        isFiltered={state === 'filtered-empty'}
      />
    </Main>
  )
}
