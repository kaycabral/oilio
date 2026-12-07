import { LockedPage } from '@/features/billing/ui/LockedPage'
import { loadReportsPage } from '@/features/reports/adapters/load-reports'
import { ReportsView } from '@/features/reports/ui/ReportsView'
import { Main } from '@cbrl/design'
import { connection } from 'next/server'

type SearchParams = Record<string, string | string[] | undefined>

export default async function ReportsHubPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>
}) {
  await connection()
  const props = await loadReportsPage(await searchParams)

  if (!props.sales) return <LockedPage capability="reports.sales" />

  return (
    <Main width="default">
      <ReportsView {...props} />
    </Main>
  )
}
