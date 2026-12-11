import { Breadcrumbs } from '@/components/breadcrumbs'
import { loadFiscalRegistry } from '@/features/fiscal/adapters/load-fiscal-registry'
import { DifalRatesSection } from '@/features/fiscal/ui/DifalRatesSection'
import { FiscalRecipientsSection } from '@/features/fiscal/ui/FiscalRecipientsSection'
import { Main } from '@cbrl/design'
import { connection } from 'next/server'

export default async function FiscalPage() {
  await connection()
  const { recipients, difalRates, canManage } = await loadFiscalRegistry()
  return (
    <Main width="narrow">
      <Breadcrumbs crumbs={[{ label: 'Cadastros fiscais', href: null }]} />
      <FiscalRecipientsSection recipients={recipients} canAnonymize={canManage} />
      <DifalRatesSection rates={difalRates} canManage={canManage} />
    </Main>
  )
}
