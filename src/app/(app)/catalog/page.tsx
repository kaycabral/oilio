import { loadCatalogPage } from '@/features/catalog/adapters/load-catalog'
import { CatalogList } from '@/features/catalog/ui/CatalogList'
import { Main } from '@cbrl/design'
import { connection } from 'next/server'

export default async function CatalogPage({
  searchParams,
}: {
  searchParams: Promise<{
    kind?: string
    categoryId?: string
    status?: string
    q?: string
    page?: string
    new?: string
    edit?: string
    tab?: string
    newCategory?: string
  }>
}) {
  await connection()
  const params = await searchParams
  const {
    items,
    page,
    pageCount,
    categories,
    categoryLabelById,
    kindFilter,
    categoryFilter,
    statusFilter,
    searchQuery,
    createKind,
    canManage,
    canDelete,
    state,
    createForm,
    openCreate,
    editItem,
  } = await loadCatalogPage(params)

  return (
    <Main width="default">
      <CatalogList
        initialTab={params.tab === 'categories' ? 'categories' : 'items'}
        openNewCategory={params.newCategory === '1'}
        items={items}
        page={page}
        pageCount={pageCount}
        categoryLabelById={categoryLabelById}
        categories={categories}
        kindFilter={kindFilter}
        categoryFilter={categoryFilter}
        statusFilter={statusFilter}
        searchQuery={searchQuery}
        createKind={createKind}
        canManage={canManage}
        canDelete={canDelete}
        isFiltered={state === 'filtered-empty'}
        createForm={createForm}
        openCreate={openCreate}
        editItem={editItem}
      />
    </Main>
  )
}
