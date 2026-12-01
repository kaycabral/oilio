import { loadMySubscriptionsPage } from '@/features/me/adapters/load-me'
import { MySubscriptionsList } from '@/features/me/ui/SubscriptionRow'
import { Main, PageHeader } from '@cbrl/design'
import type { Metadata } from 'next'
import { connection } from 'next/server'

export const metadata: Metadata = { title: 'Minhas assinaturas' }

export default async function MySubscriptionsPage() {
  await connection()
  const data = await loadMySubscriptionsPage()

  return (
    <Main width="narrow">
      <PageHeader title="Minhas assinaturas" />
      <MySubscriptionsList rows={data.empty ? [] : data.rows} />
    </Main>
  )
}
