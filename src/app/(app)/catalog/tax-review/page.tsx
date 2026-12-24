import { loadTaxContext, loadTaxReviewRows } from '@/features/catalog/adapters/tax-review'
import { TaxReviewPanel } from '@/features/catalog/ui/TaxReviewPanel'
import { requireCan } from '@/shared/org/membership'
import { toRoute } from '@/shared/routes'
import { Main, PageHeader } from '@cbrl/design'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'

export default async function CatalogTaxReviewPage() {
  await connection()
  const access = await requireCan('canManageCatalog')
  if (!access.ok) redirect(toRoute('/catalog'))
  const context = await loadTaxContext(access.ctx.membership)
  if (context.status === 'no-unit') redirect(toRoute('/select-unit'))
  return (
    <Main width="default">
      <PageHeader title="Revisar tributação" />
      {context.status === 'unsupported' ? (
        <p className="text-muted-foreground">{context.reason}</p>
      ) : (
        <TaxReviewPanel
          uf={context.uf}
          rows={await loadTaxReviewRows(access.ctx.membership.orgId, context)}
        />
      )}
    </Main>
  )
}
