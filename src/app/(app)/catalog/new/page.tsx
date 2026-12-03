import { normalizeCatalogItemKind } from '@/domain'
import { toRoute } from '@/shared/routes'
import { redirect } from 'next/navigation'

export default async function NewCatalogItemPage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string }>
}) {
  const { kind } = await searchParams
  redirect(toRoute(`/catalog?new=${normalizeCatalogItemKind(kind)}`))
}
