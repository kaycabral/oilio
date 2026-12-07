import { LockedPage } from '@/features/billing/ui/LockedPage'
import { loadSubscriptionsPage } from '@/features/subscriptions/adapters/load-subscriptions'
import { SubscriptionsList } from '@/features/subscriptions/ui/SubscriptionsList'
import { Main } from '@cbrl/design'
import { connection } from 'next/server'

export default async function SubscriptionsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string }>
}) {
  await connection()
  const { subscriptions, customers, canManage, filter, searchQuery, state, locked } =
    await loadSubscriptionsPage(await searchParams)

  if (locked) return <LockedPage capability="plans.recurring" />

  return (
    <Main width="default">
      <SubscriptionsList
        subscriptions={subscriptions}
        customers={customers}
        canManage={canManage}
        filter={filter}
        searchQuery={searchQuery}
        isFiltered={state === 'filtered-empty'}
      />
    </Main>
  )
}
