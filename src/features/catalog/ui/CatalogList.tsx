'use client'

import {
  CATALOG_STATUS_FILTERS,
  CATALOG_STATUS_LABELS,
  type CatalogStatusFilter,
} from '@/features/catalog/core/catalog-status'

import { RowActions, type RowAction } from '@/components/RowActions'
import type { CatalogItem, CatalogItemKind, Category } from '@/domain'
import {
  formatQuantityWithUnit,
  hasStartingPrice,
  isCatalogService,
  measureUnitOf,
  stockAt,
} from '@/domain'
import { useQuotaGuard } from '@/features/billing/ui/QuotaGate'
import { deleteCatalogItem } from '@/features/catalog/adapters/catalog.actions'
import type { CatalogCreateFormData } from '@/features/catalog/adapters/load-catalog'
import { catalogItemDeleteDescription } from '@/features/catalog/core/catalog-item-format'
import { CatalogCreateMenu } from '@/features/catalog/ui/CatalogCreateMenu'
import { CatalogItemDialog } from '@/features/catalog/ui/CatalogItemDialog'
import { CategoryDialog } from '@/features/catalog/ui/CategoryDialog'
import { CategoryManager } from '@/features/catalog/ui/CategoryManager'
import { ListWithTabs } from '@/features/catalog/ui/ListWithTabs'
import { catalogPriceLabel } from '@/shared/catalog-price'
import { PAGINATION_LABELS_PTBR } from '@/shared/list/pagination-labels'
import { useClientPagination } from '@/shared/list/use-client-pagination'
import { useListUrlControls } from '@/shared/list/use-list-url-controls'
import type { WithCanDelete } from '@/shared/org/delete-guard'
import { useOrg } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
import {
  Badge,
  FilterMenu,
  List,
  PageHeader,
  Tabs,
  TabsList,
  TabsTrigger,
  ToolbarSearch,
} from '@cbrl/design'
import { Handshake, Package, PackageOpen, ScanBarcode } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

export type CatalogTab = 'items' | 'categories'

function activeFilterCount(kind: string, categoryId: string, status: string): number {
  return [kind !== 'all', categoryId !== '', status !== 'all'].filter(Boolean).length
}

function catalogFilters({
  kindFilter,
  categoryFilter,
  statusFilter,
  categories,
  setParams,
}: {
  kindFilter: 'all' | CatalogItemKind
  categoryFilter: string
  statusFilter: CatalogStatusFilter | 'all'
  categories: (Category & { id: string })[]
  setParams: (params: Record<string, string | null>) => void
}) {
  return [
    {
      key: 'status',
      label: 'Situação',
      value: statusFilter === 'all' ? '' : statusFilter,
      onChange: (value: string) => setParams({ status: value || null }),
      options: [
        { value: '', label: 'Todas' },
        ...CATALOG_STATUS_FILTERS.map((status) => ({
          value: status,
          label: CATALOG_STATUS_LABELS[status],
        })),
      ],
    },
    {
      key: 'kind',
      label: 'Tipo',
      value: kindFilter === 'all' ? '' : kindFilter,
      onChange: (value: string) => setParams({ kind: value || null }),
      options: [
        { value: '', label: 'Todos' },
        { value: 'service', label: 'Serviços' },
        { value: 'product', label: 'Produtos' },
      ],
    },
    {
      key: 'category',
      label: 'Categoria',
      value: categoryFilter,
      onChange: (value: string) => setParams({ categoryId: value || null }),
      options: [
        { value: '', label: 'Todas' },
        ...categories.map((c) => ({ value: c.id, label: c.name })),
        { value: '__none', label: 'Sem categoria' },
      ],
    },
  ]
}

function isEmptyCatalog(count: number, isFiltered: boolean): boolean {
  return count === 0 && !isFiltered
}

function CatalogSearch({
  tab,
  itemQuery,
  onItemSearch,
  categoryQuery,
  onCategorySearch,
}: {
  tab: CatalogTab
  itemQuery: string
  onItemSearch: (value: string) => void
  categoryQuery: string
  onCategorySearch: (value: string) => void
}) {
  if (tab === 'items') {
    return (
      <ToolbarSearch
        key="items"
        value={itemQuery}
        onSearch={onItemSearch}
        placeholder="Buscar por nome…"
      />
    )
  }
  return (
    <ToolbarSearch
      key="categories"
      value={categoryQuery}
      onSearch={onCategorySearch}
      placeholder="Buscar categoria…"
    />
  )
}

function useCategoryDialog(openNewCategory: boolean, canManage: boolean) {
  const [categoryOpen, setCategoryOpen] = useState(false)
  const [categoryKey, setCategoryKey] = useState(0)
  const [handled, setHandled] = useState(false)

  function openCategoryDialog(): void {
    setCategoryKey((k) => k + 1)
    setCategoryOpen(true)
  }

  useEffect(() => {
    if (!openNewCategory) {
      setHandled(false)
      return
    }
    if (handled || !canManage) return
    setHandled(true)
    setCategoryKey((k) => k + 1)
    setCategoryOpen(true)
    const url = new URL(window.location.href)
    url.searchParams.delete('newCategory')
    window.history.replaceState(window.history.state, '', url)
  }, [openNewCategory, handled, canManage])

  return { categoryOpen, setCategoryOpen, categoryKey, openCategoryDialog }
}

function useItemDialogs(
  openCreate: boolean,
  editItem: WithCanDelete<CatalogItem> | null,
  setParams: (params: Record<string, string | null>) => void,
) {
  const [createOpen, setCreateOpen] = useState(openCreate)
  const [createKey, setCreateKey] = useState(0)
  const [editing, setEditing] = useState<WithCanDelete<CatalogItem> | null>(editItem)

  useEffect(() => {
    if (openCreate) setCreateOpen(true)
  }, [openCreate])

  useEffect(() => {
    if (editItem) setEditing(editItem)
  }, [editItem])

  function openCreateDialog(): void {
    setCreateKey((k) => k + 1)
    setCreateOpen(true)
  }

  function onCreateOpenChange(open: boolean): void {
    setCreateOpen(open)
    if (!open && openCreate) setParams({ new: null })
  }

  function onEditOpenChange(open: boolean): void {
    if (open) return
    setEditing(null)
    if (editItem) setParams({ edit: null })
  }

  return {
    createOpen,
    createKey,
    openCreateDialog,
    onCreateOpenChange,
    editing,
    setEditing,
    onEditOpenChange,
  }
}

export function CatalogList({
  initialTab,
  openNewCategory = false,
  items,
  categoryLabelById,
  categories,
  kindFilter,
  categoryFilter,
  statusFilter,
  searchQuery,
  createKind,
  canManage,
  canDelete,
  isFiltered,
  createForm,
  openCreate,
  editItem,
}: {
  initialTab: CatalogTab
  openNewCategory?: boolean
  items: WithCanDelete<CatalogItem>[]
  categoryLabelById: Map<string, string>
  categories: (Category & { id: string })[]
  kindFilter: 'all' | CatalogItemKind
  categoryFilter: string
  statusFilter: CatalogStatusFilter | 'all'
  searchQuery: string
  createKind: CatalogItemKind
  canManage: boolean
  canDelete: boolean
  isFiltered: boolean
  createForm: CatalogCreateFormData | null
  openCreate: boolean
  editItem: WithCanDelete<CatalogItem> | null
}) {
  const { setParams } = useListUrlControls()
  const { activeUnitId } = useOrg()
  const router = useRouter()
  const guardCreate = useQuotaGuard('catalogItems')
  const guardCategory = useQuotaGuard('categories')
  const [tab, onTabChange] = useCatalogTab(initialTab)
  const [categoryQuery, setCategoryQuery] = useState('')
  const { categoryOpen, setCategoryOpen, categoryKey, openCategoryDialog } = useCategoryDialog(
    openNewCategory,
    canManage,
  )
  const {
    createOpen,
    createKey,
    openCreateDialog,
    onCreateOpenChange,
    editing,
    setEditing,
    onEditOpenChange,
  } = useItemDialogs(openCreate, editItem, setParams)
  const { page, pageCount, pageItems, onPageChange } = useClientPagination(items, {
    resetKey: `${searchQuery}|${kindFilter}|${categoryFilter}|${statusFilter}`,
  })

  const emptyCatalog = isEmptyCatalog(items.length, isFiltered)
  const newItem = createForm ? guardCreate(openCreateDialog) : undefined
  const newCategory = canManage ? guardCategory(openCategoryDialog) : undefined

  const header = (
    <PageHeader
      title="Catálogo"
      tabs={
        <Tabs value={tab} onValueChange={onTabChange}>
          <TabsList variant="line" className="w-fit border-b-0">
            <TabsTrigger className={CLAUDE_TAB} value="items">
              Itens
            </TabsTrigger>
            <TabsTrigger className={CLAUDE_TAB} value="categories">
              Categorias
            </TabsTrigger>
          </TabsList>
        </Tabs>
      }
      toolbar={
        <>
          <CatalogSearch
            tab={tab}
            itemQuery={searchQuery}
            onItemSearch={(value) => setParams({ q: value || null })}
            categoryQuery={categoryQuery}
            onCategorySearch={setCategoryQuery}
          />
          {tab === 'items' ? (
            <FilterMenu
              activeCount={activeFilterCount(kindFilter, categoryFilter, statusFilter)}
              onClear={() => setParams({ kind: null, categoryId: null, status: null })}
              filters={catalogFilters({
                kindFilter,
                categoryFilter,
                statusFilter,
                categories,
                setParams,
              })}
            />
          ) : null}
          <CatalogCreateMenu
            onNewItem={newItem}
            onNewCategory={newCategory}
            onScan={canManage ? () => router.push(toRoute('/catalog/scan')) : undefined}
          />
        </>
      }
    />
  )

  return (
    <>
      {createForm ? (
        <CatalogItemDialog
          key={`item-${createKey}`}
          open={createOpen}
          onOpenChange={onCreateOpenChange}
          kind={createKind}
          units={createForm.units}
          categories={createForm.categories}
          memberOperations={createForm.memberOperations}
        />
      ) : null}
      {canManage ? (
        <CategoryDialog
          key={`category-${categoryKey}`}
          open={categoryOpen}
          onOpenChange={setCategoryOpen}
        />
      ) : null}
      {createForm && editing ? (
        <CatalogItemDialog
          key={editing.id}
          open
          onOpenChange={onEditOpenChange}
          kind={editing.kind}
          edit={{ item: editing }}
          units={createForm.units}
          categories={createForm.categories}
          memberOperations={createForm.memberOperations}
        />
      ) : null}
      {tab === 'categories' ? (
        <CategoryManager
          categories={categories}
          canManage={canManage}
          canDelete={canDelete}
          header={header}
          searchQuery={categoryQuery}
          onNewCategory={newCategory}
        />
      ) : (
        <ListWithTabs header={header} keepHeader={emptyCatalog}>
          <List
            items={pageItems}
            getKey={(it) => it.id}
            isFiltered={isFiltered}
            header={emptyCatalog ? undefined : header}
            pagination={{ page, pageCount, onPageChange, labels: PAGINATION_LABELS_PTBR }}
            empty={{
              icon: <PackageOpen />,
              title: 'Nenhum item no catálogo',
              description:
                'Cadastre serviços e produtos em um único lugar. Use o filtro para alternar entre os tipos.',
              ...(createForm
                ? { action: { label: 'Novo item', onClick: newItem ?? openCreateDialog } }
                : {}),
              ...(canManage
                ? {
                    suggestionsLabel: 'Outras formas de começar',
                    suggestions: [
                      {
                        icon: <ScanBarcode />,
                        title: 'Escanear produtos',
                        description:
                          'Com um leitor de código de barras: cada leitura cadastra o produto e soma ao estoque.',
                        onSelect: () => router.push(toRoute('/catalog/scan')),
                      },
                    ],
                  }
                : {}),
            }}
            filteredEmpty={{
              title: 'Nenhum item corresponde a esses filtros.',
              action: {
                label: 'Limpar filtros',
                onClick: () => setParams({ q: null, kind: null, categoryId: null, status: null }),
              },
            }}
            renderItem={(it) => {
              const isService = isCatalogService(it)
              const categoryLabel = it.categoryId
                ? (categoryLabelById.get(it.categoryId) ?? 'Sem categoria')
                : '—'
              const detail = isCatalogService(it)
                ? `${it.durationMinutes} min`
                : stockDetail(stockAt(it, activeUnitId), measureUnitOf(it))

              const actions: RowAction[] = []
              if (canManage)
                actions.push({ kind: 'button', label: 'Editar', onClick: () => setEditing(it) })
              if (canDelete) {
                actions.push({
                  kind: 'delete',
                  action: () => deleteCatalogItem(it.id),
                  title: `Excluir "${it.name}"?`,
                  description: catalogItemDeleteDescription(it.canDelete),
                })
              }

              return {
                icon: isService ? <Handshake /> : <Package />,
                title: it.name,
                badge: it.active ? undefined : <Badge variant="secondary">Inativo</Badge>,
                description: categoryLabel === '—' ? detail : `${categoryLabel} · ${detail}`,
                trailing:
                  !isService && it.priceCents === 0 ? (
                    <Badge variant="outline">Sem preço</Badge>
                  ) : (
                    catalogPriceLabel(it.priceCents, hasStartingPrice(it))
                  ),
                actions: <RowActions actions={actions} label={`Ações de ${it.name}`} />,
              }
            }}
          />
        </ListWithTabs>
      )}
    </>
  )
}

function stockDetail(stock: number, unit: ReturnType<typeof measureUnitOf>): string {
  const label = `Estoque: ${formatQuantityWithUnit(stock, unit)}`
  return stock < 0 ? `${label} (a conferir)` : label
}

function useCatalogTab(initial: CatalogTab): [CatalogTab, (value: string) => void] {
  const [tab, setTab] = useState<CatalogTab>(initial)
  useEffect(() => setTab(initial), [initial])
  function onTabChange(value: string): void {
    const next: CatalogTab = value === 'categories' ? 'categories' : 'items'
    setTab(next)
    const url = new URL(window.location.href)
    url.searchParams.delete('newCategory')
    if (next === 'items') url.searchParams.delete('tab')
    else url.searchParams.set('tab', next)
    window.history.replaceState(window.history.state, '', url)
  }
  return [tab, onTabChange]
}

const CLAUDE_TAB =
  'text-foreground font-normal data-[state=active]:font-medium not-data-[state=active]:hover:after:bg-muted-foreground not-data-[state=active]:hover:after:opacity-60'
