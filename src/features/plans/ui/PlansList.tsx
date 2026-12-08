'use client'

import { RowActions, type RowAction } from '@/components/RowActions'
import { type BillingCycle, type SubscriptionPlan } from '@/domain'
import type { PlanStatusFilter } from '@/features/plans/adapters/load-plans'
import { deletePlan } from '@/features/plans/adapters/plans.actions'
import { PAGINATION_LABELS_PTBR } from '@/shared/list/pagination-labels'
import { useClientPagination } from '@/shared/list/use-client-pagination'
import { useListUrlControls } from '@/shared/list/use-list-url-controls'
import type { WithCanDelete } from '@/shared/org/delete-guard'
import { useCapability } from '@/shared/org/org-context'
import { toRoute } from '@/shared/routes'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Badge, FilterMenu, List, PageHeader, ToolbarSearch } from '@cbrl/design'
import { CreditCard, Plus } from 'lucide-react'
import Link from 'next/link'

const CYCLE_LABELS: Record<BillingCycle, string> = {
  monthly: 'Mensal',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  annual: 'Anual',
}

function formatUsage(plan: SubscriptionPlan): string {
  if (!plan.usageLimit) return '—'
  return plan.usageLimit.kind === 'unlimited' ? 'Ilimitado' : `${plan.usageLimit.quantity}/ciclo`
}

export function PlansList({
  plans,
  searchQuery,
  cycleFilter,
  statusFilter,
  canManage,
  canDelete,
  isFiltered,
}: {
  plans: WithCanDelete<SubscriptionPlan>[]
  searchQuery: string
  cycleFilter: 'all' | BillingCycle
  statusFilter: PlanStatusFilter
  canManage: boolean
  canDelete: boolean
  isFiltered: boolean
}) {
  const { setParams } = useListUrlControls()
  const { page, pageCount, pageItems, onPageChange } = useClientPagination(plans, {
    resetKey: `${searchQuery}|${cycleFilter}|${statusFilter}`,
  })
  const canCreatePlans = useCapability('plans.recurring')
  const showCreate = canManage && canCreatePlans

  return (
    <List
      items={pageItems}
      getKey={(p) => p.id}
      isFiltered={isFiltered}
      header={
        <PageHeader
          title="Planos de assinatura"
          primaryAction={
            showCreate
              ? {
                  label: 'Novo plano',
                  icon: Plus,
                  render: (children) => <Link href={toRoute('/plans/new')}>{children}</Link>,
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
                activeCount={(cycleFilter === 'all' ? 0 : 1) + (statusFilter === 'all' ? 0 : 1)}
                onClear={() => setParams({ cycle: null, status: null })}
                filters={[
                  {
                    key: 'cycle',
                    label: 'Ciclo',
                    value: cycleFilter === 'all' ? '' : cycleFilter,
                    onChange: (value: string) => setParams({ cycle: value || null }),
                    options: [
                      { value: '', label: 'Todos' },
                      { value: 'monthly', label: CYCLE_LABELS.monthly },
                      { value: 'quarterly', label: CYCLE_LABELS.quarterly },
                      { value: 'semiannual', label: CYCLE_LABELS.semiannual },
                      { value: 'annual', label: CYCLE_LABELS.annual },
                    ],
                  },
                  {
                    key: 'status',
                    label: 'Status',
                    value: statusFilter === 'all' ? '' : statusFilter,
                    onChange: (value: string) => setParams({ status: value || null }),
                    options: [
                      { value: '', label: 'Todos' },
                      { value: 'active', label: 'Ativos' },
                      { value: 'inactive', label: 'Inativos' },
                    ],
                  },
                ]}
              />
            </>
          }
        />
      }
      pagination={{ page, pageCount, onPageChange, labels: PAGINATION_LABELS_PTBR }}
      empty={{
        icon: <CreditCard />,
        title: 'Nenhum plano cadastrado',
        description:
          'Crie seu primeiro plano de assinatura para oferecer cobrança recorrente aos clientes.',
        ...(showCreate
          ? {
              actionSlot: (
                <Link href={toRoute('/plans/new')}>
                  <Plus />
                  Novo plano
                </Link>
              ),
            }
          : {}),
      }}
      filteredEmpty={{
        title: 'Nenhum plano corresponde a esses filtros.',
        action: {
          label: 'Limpar filtros',
          onClick: () => setParams({ q: null, cycle: null, status: null }),
        },
      }}
      renderItem={(p) => {
        const actions: RowAction[] = []
        if (canManage)
          actions.push({ kind: 'link', label: 'Editar', href: toRoute(`/plans/${p.id}`) })
        if (canDelete) {
          actions.push({
            kind: 'delete',
            action: () => deletePlan(p.id),
            title: `Excluir plano "${p.name}"?`,
            description: p.canDelete
              ? 'O plano será removido em definitivo. Nenhuma assinatura ativa o referencia.'
              : 'O plano sai da oferta e novas adesões ficam bloqueadas. As assinaturas ativas permanecem até o fim do ciclo vigente e não renovam para o plano descontinuado.',
          })
        }

        return {
          icon: <CreditCard />,
          title: p.name,
          badge: (
            <Badge variant={p.active ? 'success' : 'secondary'}>
              {p.active ? 'Ativo' : 'Inativo'}
            </Badge>
          ),
          description: `${CYCLE_LABELS[p.billingCycle]} · ${formatUsage(p)}`,
          trailing: formatBRLFromCents(p.priceCents),
          actions: <RowActions actions={actions} label={`Ações do plano ${p.name}`} />,
        }
      }}
    />
  )
}
