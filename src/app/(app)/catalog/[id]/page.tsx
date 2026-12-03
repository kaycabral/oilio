import { toRoute } from '@/shared/routes'
import { redirect } from 'next/navigation'

export default async function EditCatalogItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  redirect(toRoute(`/catalog?edit=${encodeURIComponent(id)}`))
}
