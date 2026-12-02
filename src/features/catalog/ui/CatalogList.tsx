'use client'

import { RowActions, type RowAction } from '@/components/RowActions'
import type { CatalogItem, CatalogItemKind, Category } from '@/domain'
import { isCatalogService } from '@/domain'
import { deleteCatalogItem } from '@/features/catalog/adapters/catalog.actions'
import { FilteredEmpty } from '@/shared/list/FilteredEmpty'
import { PAGINATION_LABELS_PTBR } from '@/shared/list/pagination-labels'
import { ToolbarSearch } from '@/shared/list/ToolbarSearch'
import { useClientPagination } from '@/shared/list/use-client-pagination'
import { useListUrlControls } from '@/shared/list/use-list-url-controls'
import type { WithCanDelete } from '@/shared/org/delete-guard'
import { toRoute } from '@/shared/routes'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Badge, FilterMenu, List, PageHeader } from '@cbrl/design'
import { Handshake, Package, PackageOpen, Plus } from 'lucide-react'
import Link from 'next/link'

export function CatalogList({
  items,
  categoryLabelById,
  categories,
  kindFilter,
  categoryFilter,
  searchQuery,
  createKind,
  canManage,
  canDelete,
  isFiltered,
}: {
  items: WithCanDelete<CatalogItem>[]
  categoryLabelById: Map<string, string>
  categories: (Category & { id: string })[]
  kindFilter: 'all' | CatalogItemKind
  categoryFilter: string
  searchQuery: string
  createKind: CatalogItemKind
  canManage: boolean
  canDelete: boolean
  isFiltered: boolean
}) {
  const { setParams } = useListUrlControls()
  const { page, pageCount, pageItems, onPageChange } = useClientPagination(items, {
    resetKey: `${searchQuery}|${kindFilter}|${categoryFilter}`,
  })

  const header = (
    <PageHeader
      title="Catálogo"
      primaryAction={
        canManage
          ? {
              label: 'Novo item',
              icon: Plus,
              render: (children) => (
                <Link href={toRoute(`/catalog/new?kind=${createKind}`)}>{children}</Link>
              ),
            }
          : undefined
      }
      toolbar={
        <>
          <ToolbarSearch
            value={searchQuery}
            onSearch={(value) => setParams({ q: value || null })}
            placeholder="Buscar por nome…"
          />
          <FilterMenu
            activeCount={(kindFilter === 'all' ? 0 : 1) + (categoryFilter === '' ? 0 : 1)}
            onClear={() => setParams({ kind: null, categoryId: null })}
            filters={[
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
            ]}
          />
        </>
      }
    />
  )

  if (pageItems.length === 0 && isFiltered) {
    return <FilteredEmpty header={header} title="Nenhum item para o filtro selecionado." />
  }

  return (
    <List
      items={pageItems}
      getKey={(it) => it.id}
      isFiltered={isFiltered}
      header={header}
      pagination={{ page, pageCount, onPageChange, labels: PAGINATION_LABELS_PTBR }}
      empty={{
        icon: <PackageOpen />,
        title: 'Nenhum item no catálogo',
        description:
          'Cadastre serviços e produtos em um único lugar. Use o filtro para alternar entre os tipos.',
        ...(canManage
          ? {
              actionSlot: (
                <Link href={toRoute(`/catalog/new?kind=${createKind}`)}>Cadastrar item</Link>
              ),
            }
          : {}),
      }}
      filteredEmpty={{ title: 'Nenhum item para o filtro selecionado.' }}
      renderItem={(it) => {
        const isService = isCatalogService(it)
        const categoryLabel = it.categoryId
          ? (categoryLabelById.get(it.categoryId) ?? 'Sem categoria')
          : '—'
        const detail = isCatalogService(it) ? `${it.durationMinutes} min` : `Estoque: ${it.stock}`

        const actions: RowAction[] = []
        if (canManage)
          actions.push({ kind: 'link', label: 'Editar', href: toRoute(`/catalog/${it.id}`) })
        if (canDelete) {
          actions.push({
            kind: 'delete',
            action: () => deleteCatalogItem(it.id),
            title: `Excluir "${it.name}"?`,
            description: it.canDelete
              ? 'O item será removido em definitivo. Nenhuma comanda aberta ou assinatura ativa o referencia.'
              : 'O item está em comanda aberta ou coberto por assinatura ativa. Ele sai do catálogo, mas os vínculos atuais mantêm o registro congelado.',
          })
        }

        return {
          icon: isService ? <Handshake /> : <Package />,
          title: it.name,
          badge: it.active ? undefined : <Badge variant="secondary">Inativo</Badge>,
          description: categoryLabel === '—' ? detail : `${categoryLabel} · ${detail}`,
          trailing: formatBRLFromCents(it.priceCents),
          actions: <RowActions actions={actions} label={`Ações de ${it.name}`} />,
        }
      }}
    />
  )
}
