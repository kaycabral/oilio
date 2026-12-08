import { ScanPanel } from '@/features/catalog/ui/ScanPanel'
import { requireCan } from '@/shared/org/membership'
import { toRoute } from '@/shared/routes'
import { Main, PageHeader } from '@cbrl/design'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'

export default async function CatalogScanPage() {
  await connection()
  const access = await requireCan('canManageCatalog')
  if (!access.ok) redirect(toRoute('/catalog'))
  return (
    <Main width="narrow">
      <PageHeader title="Escanear produtos" />
      <ScanPanel />
    </Main>
  )
}
