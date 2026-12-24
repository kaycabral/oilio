import { loadInboundNfePage } from '@/features/fiscal/adapters/load-inbound-nfe'
import { syncWaitMs } from '@/features/fiscal/core/inbound-nfe'
import { InboundNfeList } from '@/features/fiscal/ui/InboundNfeList'
import { toRoute } from '@/shared/routes'
import { Main, PageHeader } from '@cbrl/design'
import { notFound, redirect } from 'next/navigation'
import { connection } from 'next/server'

export default async function PurchaseInvoicesPage() {
  await connection()
  const page = await loadInboundNfePage()
  if (page.status === 'off') notFound()
  if (page.status === 'forbidden') redirect(toRoute('/catalog'))
  if (page.status === 'no-unit') redirect(toRoute('/select-unit'))
  return (
    <Main width="default">
      <PageHeader title="Notas de compra" />
      <InboundNfeList
        unitId={page.unitId}
        timeZone={page.timeZone}
        enabled={page.enabled && page.hasCertificate}
        canAct={page.canAct}
        waitMs={syncWaitMs(page.sync, new Date())}
        running={page.sync?.running ?? false}
        lastMessage={page.sync?.lastMessage ?? null}
        documents={page.documents}
      />
    </Main>
  )
}
