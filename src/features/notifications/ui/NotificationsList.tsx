'use client'

import { FiltersMenu } from '@/components/filters-menu'
import type { NotificationView } from '@/features/notifications/core/notification-list'
import { useListUrlControls } from '@/shared/list/use-list-url-controls'
import { Badge, List } from '@cbrl/design'
import { AlertTriangle, Bell, Cake, Clock, CreditCard, ShoppingCart, UserPlus } from 'lucide-react'

type Props = {
  notifications: NotificationView[]
  activeType: string
}

const TYPE_CONFIG: Record<string, { icon: typeof Bell; label: string }> = {
  birthday: { icon: Cake, label: 'Aniversário' },
  subscription_expiring_tomorrow: { icon: Clock, label: 'Vence amanhã' },
  subscription_expired: { icon: AlertTriangle, label: 'Vencida' },
  subscription_overdue_followup: { icon: AlertTriangle, label: 'Follow-up' },
  order_stale: { icon: ShoppingCart, label: 'Venda pendente' },
  cash_register_open: { icon: CreditCard, label: 'Caixa aberto' },
  new_customer: { icon: UserPlus, label: 'Novo cliente' },
  payment_failure: { icon: AlertTriangle, label: 'Falha pagamento' },
}

const ALL = 'all'

function formatDate(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export function NotificationsList({ notifications, activeType }: Props) {
  const { setParams } = useListUrlControls()

  return (
    <List
      items={notifications}
      getKey={(n) => n.id}
      isFiltered={activeType !== ''}
      toolbarExtra={
        <FiltersMenu
          onClear={() => setParams({ type: null })}
          choices={[
            {
              key: 'type',
              label: 'Tipo',
              allLabel: 'Todas',
              value: activeType === '' ? ALL : activeType,
              onChange: (value) => setParams({ type: value === ALL ? null : value }),
              options: Object.entries(TYPE_CONFIG).map(([value, { label }]) => ({ value, label })),
            },
          ]}
        />
      }
      empty={{ icon: <Bell />, title: 'Nenhuma notificação encontrada' }}
      filteredEmpty={{ title: 'Nenhuma notificação encontrada' }}
      renderItem={(n) => {
        const config = TYPE_CONFIG[n.type] ?? { icon: Bell, label: n.type }
        const Icon = config.icon
        const isRead = n.readAt !== null || n.dispatchedAt !== null
        return {
          icon: <Icon />,
          title: config.label,
          badge: isRead ? undefined : <Badge>nova</Badge>,
          description: `${formatDate(n.createdAt)} · ${n.source}`,
        }
      }}
    />
  )
}
