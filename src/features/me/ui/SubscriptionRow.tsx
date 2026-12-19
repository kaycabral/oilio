'use client'

import type { CustomerCancelReason, Subscription } from '@/domain'
import { CUSTOMER_CANCEL_REASON_MESSAGES, SUBSCRIPTION_STATUS_LABEL } from '@/domain'
import { cancelOwnSubscription } from '@/features/me/adapters/subscriptions.actions'
import { Button, List } from '@cbrl/design'
import { CreditCard } from 'lucide-react'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

export type SubscriptionRowData = {
  subscription: Subscription
  orgName: string
  canCancel: boolean
  cantCancelReason: CustomerCancelReason | null
}

function statusLine(data: SubscriptionRowData, cancelled: boolean): string {
  if (cancelled) return 'Cancelamento solicitado. A assinatura encerra ao fim do ciclo atual.'
  const { subscription } = data
  const status = `Status: ${SUBSCRIPTION_STATUS_LABEL[subscription.status]}`
  return subscription.cancelAtPeriodEnd ? `${status} · cancela ao fim do ciclo` : status
}

export function MySubscriptionsList({ rows }: { rows: readonly SubscriptionRowData[] }) {
  const [cancelled, setCancelled] = useState<ReadonlySet<string>>(new Set())
  return (
    <List
      aria-label="Minhas assinaturas"
      items={rows}
      getKey={(row) => row.subscription.id}
      empty={{
        icon: <CreditCard />,
        title: 'Nenhuma assinatura',
        description: 'Você ainda não possui assinaturas. Entre em contato com seu estabelecimento.',
      }}
      renderItem={(row) => {
        const done = cancelled.has(row.subscription.id)
        return {
          title: row.orgName,
          description: `${row.subscription.plan.name} · ${statusLine(row, done)}`,
          actions: done ? undefined : (
            <SubscriptionActions
              data={row}
              onCancelled={() => setCancelled((prev) => new Set(prev).add(row.subscription.id))}
            />
          ),
        }
      }}
    />
  )
}

function SubscriptionActions({
  data,
  onCancelled,
}: {
  data: SubscriptionRowData
  onCancelled: () => void
}) {
  const [pending, startTransition] = useTransition()
  const { subscription, canCancel, cantCancelReason } = data

  if (!canCancel) {
    return (
      <span className="text-muted-foreground text-xs">
        {cantCancelReason ? CUSTOMER_CANCEL_REASON_MESSAGES[cantCancelReason] : null}
      </span>
    )
  }

  function handleCancel() {
    startTransition(async () => {
      const result = await cancelOwnSubscription({
        orgId: subscription.orgId,
        subscriptionId: subscription.id,
      })
      if (!result.ok) toast.error(result.error)
      else onCancelled()
    })
  }

  return (
    <Button
      variant="destructive"
      size="sm"
      onClick={handleCancel}
      pending={pending}
      pendingLabel="Cancelando…"
    >
      Cancelar assinatura
    </Button>
  )
}
