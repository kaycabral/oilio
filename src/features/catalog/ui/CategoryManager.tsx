'use client'

import type { DeletionImpact } from '@/components/destructive/DeleteAction'
import { RowActions, type RowAction } from '@/components/RowActions'
import type { Category } from '@/domain'
import {
  deleteCategory,
  getCategoryDeletionImpactAction,
} from '@/features/categories/adapters/categories.actions'
import { List } from '@cbrl/design'
import { Tag } from 'lucide-react'
import { useState } from 'react'
import { CategoryDialog } from './CategoryDialog'
import { ListWithTabs } from './ListWithTabs'

function buildCategoryImpact(categoryId: string): () => Promise<DeletionImpact> {
  return async () => {
    const r = await getCategoryDeletionImpactAction(categoryId)
    if ('error' in r) return { lines: [], blockedReason: r.error }
    if (r.itemCount === 0) return { lines: [] }
    return {
      lines: [`Deixar ${r.itemCount} ${r.itemCount > 1 ? 'itens' : 'item'} sem categoria`],
    }
  }
}

export function CategoryManager({
  categories,
  canManage,
  canDelete,
  header,
  searchQuery,
  onNewCategory,
}: {
  categories: Category[]
  canManage: boolean
  canDelete: boolean
  header: React.ReactNode
  searchQuery: string
  onNewCategory?: () => void
}) {
  const q = searchQuery.trim().toLocaleLowerCase('pt-BR')
  const shown = q
    ? categories.filter((c) => c.name.toLocaleLowerCase('pt-BR').includes(q))
    : categories

  const [editing, setEditing] = useState<Category | null>(null)
  const keepHeader = categories.length === 0
  return (
    <>
      {editing ? (
        <CategoryDialog
          key={editing.id}
          open
          onOpenChange={(open) => {
            if (!open) setEditing(null)
          }}
          category={editing}
        />
      ) : null}
      <ListWithTabs header={header} keepHeader={keepHeader}>
        <List
          items={shown}
          getKey={(c) => c.id}
          isFiltered={q !== '' && categories.length > 0}
          header={keepHeader ? undefined : header}
          empty={{
            icon: <Tag />,
            title: 'Nenhuma categoria ainda',
            description:
              'Organize serviços e produtos. As categorias alimentam o filtro e o seletor de categoria do item.',
            ...(onNewCategory
              ? { action: { label: 'Nova categoria', onClick: onNewCategory } }
              : {}),
          }}
          filteredEmpty={{ title: 'Nenhuma categoria com esse nome.' }}
          renderItem={(c) => {
            const actions: RowAction[] = []
            if (canManage) {
              actions.push({ kind: 'button', label: 'Editar', onClick: () => setEditing(c) })
            }
            if (canDelete) {
              actions.push({
                kind: 'delete',
                action: () => deleteCategory(c.id),
                title: `Excluir categoria "${c.name}"?`,
                description:
                  'Os itens desta categoria passam a aparecer como “Sem categoria”. Pedidos, relatórios e assinaturas não são afetados.',
                loadImpact: buildCategoryImpact(c.id),
              })
            }
            return {
              icon: <Tag />,
              title: c.name,
              actions: <RowActions actions={actions} label={`Ações de ${c.name}`} />,
            }
          }}
        />
      </ListWithTabs>
    </>
  )
}
