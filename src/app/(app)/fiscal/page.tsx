import { Breadcrumbs } from '@/components/breadcrumbs'
import { loadFiscalRegistry } from '@/features/fiscal/adapters/load-fiscal-registry'
import { DifalRatesSection } from '@/features/fiscal/ui/DifalRatesSection'
import { Main } from '@cbrl/design'
import { connection } from 'next/server'

export default async function FiscalPage() {
  await connection()
  const { difalRates, canManage } = await loadFiscalRegistry()
  return (
    <Main width="narrow">
      <Breadcrumbs crumbs={[{ label: 'Cadastros fiscais', href: null }]} />
      <DifalRatesSection rates={difalRates} canManage={canManage} />
    </Main>
  )
}
