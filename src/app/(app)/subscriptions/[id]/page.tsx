import { Breadcrumbs } from '@/components/breadcrumbs'
import { loadSubscriptionDetail } from '@/features/subscriptions/adapters/load-subscriptions'
import { SubscriptionDetail } from '@/features/subscriptions/ui/SubscriptionDetail'
import { Main } from '@cbrl/design'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'

export default async function SubscriptionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await connection()
  const { id } = await params
  const data = await loadSubscriptionDetail(id)
  if (!data) notFound()

  if (data.locked) notFound()

  return (
    <Main width="narrow">
      <div className="space-y-6">
        <Breadcrumbs
          crumbs={[
            { label: 'Assinaturas', href: '/subscriptions' },
            { label: data.customer?.name ?? 'Cliente removido', href: null },
          ]}
        />
        <SubscriptionDetail
          subscription={data.subscription}
          customer={data.customer}
          charges={data.charges}
          activePlans={data.activePlans}
          canManage={data.canManage}
        />
      </div>
    </Main>
  )
}
