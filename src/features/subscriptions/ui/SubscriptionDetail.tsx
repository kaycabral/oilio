'use client'

import {
  type BillingCycle,
  type Charge,
  type ChargeStatus,
  type Customer,
  type Subscription,
  type SubscriptionPlan,
  type SubscriptionStatus,
  remainingUsage,
  SUBSCRIPTION_STATUS_LABEL,
} from '@/domain'
import {
  markChargeFailed,
  markChargePaid,
  renewSubscription,
} from '@/features/subscriptions/adapters/subscription-charges.actions'
import {
  cancelSubscription,
  changeSubscriptionPlan,
  reactivateSubscription,
} from '@/features/subscriptions/adapters/subscriptions.actions'
import { formatBRLFromCents } from '@cbrl/br/money'
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Label,
  List,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Typography,
} from '@cbrl/design'
import { Receipt } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

const STATUS_CLASS: Record<SubscriptionStatus, string> = {
  active: 'bg-success-muted text-success-muted-foreground',
  past_due: 'bg-warning-muted text-warning-muted-foreground',
  cancelled: 'bg-muted text-muted-foreground',
  cancelled_for_non_payment: 'bg-destructive/10 text-destructive',
}

const CYCLE_LABEL: Record<BillingCycle, string> = {
  monthly: 'Mensal',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  annual: 'Anual',
}

const CHARGE_LABEL: Record<ChargeStatus, string> = {
  scheduled: 'Agendada',
  paid: 'Paga',
  failed: 'Falhou',
  recovering: 'Em recuperação',
  refunded: 'Estornada',
  cancelled: 'Cancelada',
}

const CHARGE_TONE: Record<ChargeStatus, 'secondary' | 'success' | 'destructive' | 'warning'> = {
  scheduled: 'secondary',
  paid: 'success',
  failed: 'destructive',
  recovering: 'warning',
  refunded: 'secondary',
  cancelled: 'secondary',
}

function chargeDetails(c: Charge): string {
  return [
    `Período: ${formatDate(c.periodStartAt)} → ${formatDate(c.periodEndAt)}`,
    c.attempts > 0 ? `Tentativas: ${c.attempts}` : null,
    c.paidAt ? `Paga em ${formatDateTime(c.paidAt)}` : null,
    c.failureReason ? `Motivo: ${c.failureReason}` : null,
  ]
    .filter((part) => part !== null)
    .join(' · ')
}

function formatDate(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('pt-BR', { dateStyle: 'medium' })
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

function SubscriptionActions({
  subscription,
  switchablePlans,
  reason,
  setReason,
  newPlanId,
  setNewPlanId,
  pending,
  error,
  run,
}: {
  subscription: Subscription
  switchablePlans: SubscriptionPlan[]
  reason: string
  setReason: (v: string) => void
  newPlanId: string
  setNewPlanId: (v: string) => void
  pending: boolean
  error: string | null
  run: (action: () => Promise<{ ok: boolean; error?: string }>) => void
}) {
  return (
    <section className="border-border space-y-3 rounded-md border p-4">
      <h2 className="text-ui font-semibold">Ações</h2>
      {subscription.status !== 'cancelled' ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => run(() => renewSubscription(subscription.id))}
              disabled={pending}
            >
              Renovar agora
            </Button>
            {subscription.cancelAtPeriodEnd ? (
              <Button
                variant="outline"
                onClick={() => run(() => reactivateSubscription(subscription.id))}
                disabled={pending}
              >
                Cancelar cancelamento
              </Button>
            ) : (
              <Button
                variant="destructive"
                onClick={() => run(() => cancelSubscription(subscription.id, reason || null))}
                disabled={pending}
              >
                Cancelar assinatura
              </Button>
            )}
          </div>
          {!subscription.cancelAtPeriodEnd ? (
            <label htmlFor="subscription-cancel-reason" className="flex flex-col gap-1 pt-1">
              <span className="text-muted-foreground text-xs">
                Motivo (opcional, apenas para histórico)
              </span>
              <Input
                autoComplete="off"
                id="subscription-cancel-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Ex.: cliente mudou de cidade"
                className="h-9"
              />
            </label>
          ) : null}

          <div className="border-border space-y-2 rounded-md border border-dashed p-3">
            <span className="text-ui font-medium">Trocar plano</span>
            <p className="text-muted-foreground text-xs">
              Move o assinante para outro plano a partir de agora. O novo plano é congelado na
              assinatura; a renovação herda o novo plano.
            </p>
            {switchablePlans.length === 0 ? (
              <p className="text-muted-foreground text-xs">Nenhum outro plano ativo disponível.</p>
            ) : (
              <div className="flex flex-wrap items-end gap-2">
                <Label htmlFor="change-plan" className="sr-only">
                  Plano de destino
                </Label>
                <Select value={newPlanId} onValueChange={(value) => setNewPlanId(value)}>
                  <SelectTrigger id="change-plan">
                    <SelectValue placeholder="Selecione um plano…" />
                  </SelectTrigger>
                  <SelectContent>
                    {switchablePlans.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name} · {formatBRLFromCents(p.priceCents)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  disabled={pending || !newPlanId}
                  onClick={() => run(() => changeSubscriptionPlan(subscription.id, newPlanId))}
                >
                  Trocar plano
                </Button>
              </div>
            )}
          </div>
        </>
      ) : (
        <p className="text-muted-foreground text-ui">Assinatura encerrada.</p>
      )}
      {error ? <p className="text-destructive text-ui">{error}</p> : null}
    </section>
  )
}

export function SubscriptionDetail({
  subscription,
  customer,
  charges,
  activePlans,
  canManage,
}: {
  subscription: Subscription
  customer: Customer | null
  charges: Charge[]
  activePlans: SubscriptionPlan[]
  canManage: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [reason, setReason] = useState('')

  const switchablePlans = activePlans.filter((p) => p.id !== subscription.plan.planId)
  const [newPlanId, setNewPlanId] = useState('')

  const usage = remainingUsage(subscription.currentPeriod.consumed, subscription.plan.usageLimit)

  function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null)
    startTransition(async () => {
      const res = await action()
      if (res.ok) router.refresh()
      else setError(res.error ?? 'Falhou')
    })
  }

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Typography variant="h3" as="h1">
            {customer?.name ?? 'Cliente removido'}
          </Typography>
          <div role="group" aria-label="Plano atual" className="text-muted-foreground text-ui mt-1">
            {subscription.plan.name} · {CYCLE_LABEL[subscription.plan.billingCycle]} ·{' '}
            {formatBRLFromCents(subscription.plan.priceCents)}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${STATUS_CLASS[subscription.status]}`}
          >
            {SUBSCRIPTION_STATUS_LABEL[subscription.status]}
          </span>
          {subscription.cancelAtPeriodEnd && subscription.status !== 'cancelled' ? (
            <span className="bg-muted text-muted-foreground rounded-full px-3 py-1 text-xs">
              Cancela ao fim do ciclo
            </span>
          ) : null}
        </div>
      </header>

      <section className="grid gap-3 sm:grid-cols-2">
        <SummaryCard label="Período atual">
          {formatDate(subscription.currentPeriod.startAt)} →{' '}
          {formatDate(subscription.currentPeriod.endAt)}
        </SummaryCard>
        <SummaryCard label="Próxima cobrança">
          {formatDate(subscription.nextChargeDate)}
        </SummaryCard>
        <SummaryCard label="Uso no ciclo">
          {usage == null
            ? 'Ilimitado'
            : `${subscription.currentPeriod.consumed} consumido${
                subscription.currentPeriod.consumed === 1 ? '' : 's'
              } · ${usage} restante${usage === 1 ? '' : 's'}`}
        </SummaryCard>
      </section>

      {canManage ? (
        <SubscriptionActions
          subscription={subscription}
          switchablePlans={switchablePlans}
          reason={reason}
          setReason={setReason}
          newPlanId={newPlanId}
          setNewPlanId={setNewPlanId}
          pending={pending}
          error={error}
          run={run}
        />
      ) : null}

      <section className="space-y-3">
        <h2 className="text-ui font-semibold">Cobranças</h2>
        {charges.length === 0 ? (
          <EmptyState icon={<Receipt />} title="Nenhuma cobrança ainda" />
        ) : (
          <List
            items={charges}
            getKey={(c) => c.id}
            renderItem={(c) => ({
              icon: <Receipt />,
              title: `Vencimento: ${formatDate(c.dueDate)}`,
              badge: <Badge variant={CHARGE_TONE[c.status]}>{CHARGE_LABEL[c.status]}</Badge>,
              description: chargeDetails(c),
              trailing: formatBRLFromCents(c.amountCents),
              actions:
                canManage &&
                c.status !== 'paid' &&
                c.status !== 'refunded' &&
                c.status !== 'cancelled' ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => run(() => markChargePaid(c.id))}
                      disabled={pending}
                    >
                      Marcar paga
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        run(() => markChargeFailed(c.id, prompt('Motivo da falha?') ?? null))
                      }
                      disabled={pending}
                    >
                      Marcar falha
                    </Button>
                  </>
                ) : undefined,
            })}
          />
        )}
      </section>
    </>
  )
}

function SummaryCard({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-border rounded-md border p-3">
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className="text-ui mt-1">{children}</div>
    </div>
  )
}
