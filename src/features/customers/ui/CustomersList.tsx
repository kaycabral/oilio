'use client'

import { BirthdayIndicator } from '@/components/BirthdayIndicator'
import { RowActions, type RowAction } from '@/components/RowActions'
import { WhatsappAction } from '@/components/WhatsappAction'
import type { DeletionImpact } from '@/components/destructive/DeleteAction'
import { type Customer } from '@/domain'
import { useQuotaGuard } from '@/features/billing/ui/QuotaGate'
import {
  deleteCustomer,
  getCustomerDeletionImpactAction,
  getCustomerProfile,
} from '@/features/customers/adapters/customers.actions'
import type { CustomerProfile } from '@/features/customers/core/customer-profile'
import {
  PROFILE_GAP_LABELS,
  PROFILE_GAPS,
  serializeProfileGaps,
  type ProfileGap,
} from '@/features/customers/core/profile-gaps'
import { isBirthdayToday } from '@/shared/birthday'
import { PAGINATION_LABELS_PTBR } from '@/shared/list/pagination-labels'
import { useListUrlControls } from '@/shared/list/use-list-url-controls'
import { formatBrazilPhone } from '@cbrl/br/phone'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  FilterMenu,
  List,
  PageHeader,
  ToolbarSearch,
} from '@cbrl/design'
import { UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { CustomerDialog } from './CustomerDialog'

function buildImpact(c: Customer): () => Promise<DeletionImpact> {
  return async () => {
    const i = await getCustomerDeletionImpactAction(c.id)
    if ('error' in i) return { lines: [], blockedReason: i.error }

    const lines: string[] = []
    if (i.activeSubscription) {
      const due = new Date(i.activeSubscription.periodEndAt).toLocaleDateString('pt-BR')
      lines.push(`Cancelar a assinatura ${i.activeSubscription.planName} (vence em ${due})`)
    }
    if (i.futureAppointments > 0) {
      const n = i.futureAppointments
      lines.push(`Cancelar ${n} agendamento${n > 1 ? 's' : ''} futuro${n > 1 ? 's' : ''}`)
    }

    const blockedReason =
      i.openComandas > 0
        ? `Há ${i.openComandas} comanda${i.openComandas > 1 ? 's' : ''} aberta${
            i.openComandas > 1 ? 's' : ''
          }. Feche ou cancele antes de excluir.`
        : null

    return { lines, blockedReason }
  }
}

function initials(name: string): string {
  const parts = name
    .trim()
    .split(/[\s@.]+/)
    .filter(Boolean)
  const first = parts[0]?.[0] ?? ''
  const second = parts[1]?.[0] ?? ''
  return (first + second).toUpperCase() || '?'
}

export function CustomersList({
  customers,
  page,
  pageCount,
  searchQuery,
  gapFilter,
  gapCounts,
  canDelete,
  isFiltered,
}: {
  customers: Customer[]
  page: number
  pageCount: number
  searchQuery: string
  gapFilter: ProfileGap[]
  gapCounts: Record<ProfileGap, number>
  canDelete: boolean
  isFiltered: boolean
}) {
  const { setParams } = useListUrlControls()
  const onPageChange = (next: number) => setParams({ page: next > 1 ? String(next) : null })
  const [createOpen, setCreateOpen] = useState(false)
  const guardCreate = useQuotaGuard('customers')
  const [editing, setEditing] = useState<{
    customer: Customer
    profile: CustomerProfile
  } | null>(null)

  async function openEdit(customer: Customer) {
    const result = await getCustomerProfile(customer.id)
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    setEditing({ customer, profile: result.profile })
  }

  const header = (
    <>
      <PageHeader
        title="Clientes"
        primaryAction={{
          label: 'Novo cliente',
          icon: UserPlus,
          onSelect: guardCreate(() => setCreateOpen(true)),
        }}
        toolbar={
          <>
            <ToolbarSearch
              value={searchQuery}
              onSearch={(value) => setParams({ q: value || null })}
              placeholder="Buscar por nome ou celular…"
            />
            <FilterMenu
              layout="flat"
              activeCount={gapFilter.length > 0 ? 1 : 0}
              onClear={() => setParams({ missing: null })}
              filters={[
                {
                  key: 'missing',
                  kind: 'multi',
                  label: 'Cadastro incompleto',
                  values: gapFilter,
                  options: PROFILE_GAPS.map((gap) => ({
                    value: gap,
                    label: PROFILE_GAP_LABELS[gap],
                    count: gapCounts[gap],
                  })),
                  onChange: (values: string[]) =>
                    setParams({ missing: serializeProfileGaps(values) }),
                },
              ]}
            />
          </>
        }
      />
    </>
  )

  return (
    <>
      <CustomerDialog open={createOpen} onOpenChange={setCreateOpen} />
      {editing ? (
        <CustomerDialog
          key={editing.customer.id}
          open
          customer={editing.customer}
          profile={editing.profile}
          onOpenChange={(open) => {
            if (!open) setEditing(null)
          }}
        />
      ) : null}
      <List
        items={customers}
        getKey={(c) => c.id}
        isFiltered={isFiltered}
        header={header}
        pagination={{ page, pageCount, onPageChange, labels: PAGINATION_LABELS_PTBR }}
        empty={{
          icon: <Users />,
          title: 'Nenhum cliente cadastrado',
          description: 'Cadastre seu primeiro cliente na hora ou envie um convite pelo WhatsApp.',
          action: { label: 'Novo cliente', onClick: guardCreate(() => setCreateOpen(true)) },
        }}
        filteredEmpty={{
          title: 'Nenhum cliente corresponde a essa busca.',
          action: {
            label: 'Limpar busca e filtros',
            onClick: () => setParams({ q: null, missing: null }),
          },
        }}
        renderItem={(c) => {
          const actions: RowAction[] = []
          if (!c.hasAccount) {
            actions.push({ kind: 'button', label: 'Editar', onClick: () => void openEdit(c) })
          }
          if (canDelete) {
            actions.push({
              kind: 'delete',
              action: () => deleteCustomer(c.id),
              title: `Excluir cliente "${c.name}"?`,
              description:
                'O cliente sai das listas e dos seletores. O histórico de vendas é preservado, com o nome (não é anonimização — essa é uma ação do próprio titular).',
              confirmText: c.name,
              loadImpact: buildImpact(c),
            })
          }
          return {
            leading: (
              <Avatar>
                {c.avatarUrl ? <AvatarImage src={c.avatarUrl} alt="" /> : null}
                <AvatarFallback>{initials(c.name)}</AvatarFallback>
              </Avatar>
            ),
            title:
              c.birthDate && isBirthdayToday(c.birthDate) ? (
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate">{c.name}</span>
                  <BirthdayIndicator />
                </span>
              ) : (
                c.name
              ),
            description: c.mobile ? formatBrazilPhone(c.mobile) : undefined,
            actions: (
              <>
                <RowActions actions={actions} label={`Ações de ${c.name}`} />
                <WhatsappAction phone={c.mobile} label={`WhatsApp de ${c.name}`} />
              </>
            ),
          }
        }}
      />
    </>
  )
}
