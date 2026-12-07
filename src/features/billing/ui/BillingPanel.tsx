'use client'

import { type BillingCycle, type Tier } from '@/domain/billing/tiers'
import { cancelSubscription } from '@/features/billing/adapters/cancel.actions'
import { manageBilling, startCheckout } from '@/features/billing/adapters/checkout.actions'
import type { InvoiceSummary, PaymentMethodSummary } from '@/shared/billing/billing-details'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Badge,
  Button,
  SettingsEmpty,
  SettingsGroup,
  SettingsItem,
} from '@cbrl/design'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'

const TIER_LABEL: Record<Tier, string> = {
  free: 'Grátis',
  pro: 'Pro',
  max: 'Max',
}

const STATUS_LABEL: Record<string, string> = {
  active: 'Ativa',
  trialing: 'Em teste',
  past_due: 'Pagamento pendente',
  canceled: 'Cancelada',
  incomplete: 'Incompleta',
}

const INVOICE_STATUS_LABEL: Record<string, string> = {
  paid: 'Paga',
  open: 'Em aberto',
  void: 'Anulada',
  uncollectible: 'Não paga',
  draft: 'Rascunho',
}

const CARD_BRAND_LABEL: Record<string, string> = {
  visa: 'Visa',
  mastercard: 'Mastercard',
  amex: 'American Express',
  elo: 'Elo',
  hipercard: 'Hipercard',
  discover: 'Discover',
  diners: 'Diners Club',
  jcb: 'JCB',
  unionpay: 'UnionPay',
}

type BillingPanelProps = {
  tier: Tier
  status: string
  billingCycle: BillingCycle | null
  unitName: string | null
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  hasStripeCustomer: boolean
  canManageBilling: boolean
  paymentMethod: PaymentMethodSummary | null
  invoices: InvoiceSummary[]
  onlineBooking?: { used: number; quota: number; missed: number } | null
}

function formatDate(iso: string | null): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
}

function formatPeriodEnd(iso: string | null): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })
}

function formatAmount(amount: number, currency: string): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format(amount / 100)
}

export function BillingPanel({
  tier,
  status,
  billingCycle,
  unitName,
  currentPeriodEnd,
  cancelAtPeriodEnd,
  hasStripeCustomer,
  canManageBilling,
  paymentMethod,
  invoices,
  onlineBooking = null,
}: BillingPanelProps) {
  const [pending, startTransition] = useTransition()
  const [cycle, setCycle] = useState<BillingCycle>(billingCycle ?? 'annual')
  const periodEnd = formatPeriodEnd(currentPeriodEnd)
  const isPaid = tier !== 'free'
  const canCancel = canManageBilling && isPaid && hasStripeCustomer && !cancelAtPeriodEnd

  function subscribe(target: Exclude<Tier, 'free'>) {
    startTransition(async () => {
      const form = new FormData()
      form.set('tier', target)
      form.set('cycle', cycle)
      const res = await startCheckout(form)
      if (!res.ok) toast.error(res.error)
    })
  }

  function openPortal() {
    startTransition(async () => {
      const res = await manageBilling()
      if (!res.ok) toast.error(res.error)
    })
  }

  if (!isPaid) {
    return (
      <SubscribeCard
        canManageBilling={canManageBilling}
        cycle={cycle}
        onCycle={setCycle}
        onSubscribe={subscribe}
        pending={pending}
        onlineBooking={onlineBooking}
      />
    )
  }

  const contextLine = [
    unitName ? `Unidade ${unitName}` : null,
    periodEnd ? `${cancelAtPeriodEnd ? 'acesso até' : 'renova em'} ${periodEnd}` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <>
      <SettingsGroup title="Plano">
        <SettingsItem label={`Plano ${TIER_LABEL[tier]}`} description={contextLine}>
          <Badge variant={cancelAtPeriodEnd ? 'outline' : 'default'}>
            {cancelAtPeriodEnd ? 'Cancela no fim do ciclo' : (STATUS_LABEL[status] ?? status)}
          </Badge>
          {canManageBilling ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={openPortal}
              pending={pending}
              pendingLabel="Abrindo…"
            >
              Ajustar plano
            </Button>
          ) : null}
        </SettingsItem>
      </SettingsGroup>

      <PaymentGroup
        paymentMethod={paymentMethod}
        canManageBilling={canManageBilling}
        onManage={openPortal}
        pending={pending}
      />

      <InvoicesGroup invoices={invoices} />

      {canCancel && <CancellationZone tier={tier} periodEnd={periodEnd} />}
    </>
  )
}

function PaymentGroup({
  paymentMethod,
  canManageBilling,
  onManage,
  pending,
}: {
  paymentMethod: PaymentMethodSummary | null
  canManageBilling: boolean
  onManage: () => void
  pending: boolean
}) {
  return (
    <SettingsGroup title="Pagamento">
      {paymentMethod ? (
        <SettingsItem
          label={`${CARD_BRAND_LABEL[paymentMethod.brand] ?? paymentMethod.brand} •••• ${paymentMethod.last4}`}
          description={`Expira ${String(paymentMethod.expMonth).padStart(2, '0')}/${paymentMethod.expYear}`}
        >
          {canManageBilling ? (
            <Button variant="secondary" size="sm" onClick={onManage} disabled={pending}>
              Atualizar
            </Button>
          ) : undefined}
        </SettingsItem>
      ) : (
        <SettingsEmpty>
          Nenhum cartão salvo.
          {canManageBilling ? ' Adicione um pelo portal de cobrança ("Ajustar plano").' : ''}
        </SettingsEmpty>
      )}
    </SettingsGroup>
  )
}

function InvoicesGroup({ invoices }: { invoices: InvoiceSummary[] }) {
  return (
    <SettingsGroup title="Faturas" listLabel={invoices.length > 0 ? 'Faturas' : undefined}>
      {invoices.length === 0 ? <SettingsEmpty>Nenhuma fatura ainda.</SettingsEmpty> : null}
      {invoices.map((inv) => (
        <SettingsItem
          key={inv.id}
          as="li"
          label={<span className="tabular-nums">{formatAmount(inv.amount, inv.currency)}</span>}
          description={`${formatDate(inv.date)} · ${INVOICE_STATUS_LABEL[inv.status] ?? inv.status}`}
        >
          {inv.hostedUrl ? (
            <Button asChild variant="secondary" size="sm">
              <a href={inv.hostedUrl} target="_blank" rel="noopener noreferrer">
                Ver
              </a>
            </Button>
          ) : null}
        </SettingsItem>
      ))}
    </SettingsGroup>
  )
}

function SubscribeCard({
  canManageBilling,
  cycle,
  onCycle,
  onSubscribe,
  pending,
  onlineBooking,
}: {
  canManageBilling: boolean
  cycle: BillingCycle
  onCycle: (c: BillingCycle) => void
  onSubscribe: (t: Exclude<Tier, 'free'>) => void
  pending: boolean
  onlineBooking: { used: number; quota: number; missed: number } | null
}) {
  return (
    <SettingsGroup title="Assinar um plano">
      <SettingsItem
        label="Plano Grátis"
        description="Desbloqueie assinaturas, comissões, copiloto e relatórios. Você só paga pelas unidades que usar."
      >
        <Badge variant="outline">Ativo</Badge>
      </SettingsItem>
      {onlineBooking ? <OnlineBookingItem usage={onlineBooking} /> : null}
      {canManageBilling ? (
        <>
          <SettingsItem label="Ciclo">
            <Button
              variant={cycle === 'monthly' ? 'default' : 'secondary'}
              size="sm"
              onClick={() => onCycle('monthly')}
            >
              Mensal
            </Button>
            <Button
              variant={cycle === 'annual' ? 'default' : 'secondary'}
              size="sm"
              onClick={() => onCycle('annual')}
            >
              Anual (2 meses grátis)
            </Button>
          </SettingsItem>
          <SettingsItem label="Pro">
            <Button size="sm" onClick={() => onSubscribe('pro')} disabled={pending}>
              {pending ? 'Redirecionando…' : 'Assinar o Pro'}
            </Button>
          </SettingsItem>
        </>
      ) : (
        <SettingsEmpty>Peça ao dono do Negócio para assinar um plano.</SettingsEmpty>
      )}
    </SettingsGroup>
  )
}

function CancellationZone({ tier, periodEnd }: { tier: Tier; periodEnd: string | null }) {
  const [pending, startTransition] = useTransition()

  function confirmCancel() {
    startTransition(async () => {
      const res = await cancelSubscription()
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      toast.success('Plano cancelado. Você mantém o acesso até o fim do período pago.')
    })
  }

  return (
    <SettingsGroup title="Cancelamento">
      <SettingsItem
        label="Encerrar assinatura"
        description={`Interrompe a cobrança recorrente. Você mantém o acesso até o fim do período pago${periodEnd ? ` (${periodEnd})` : ''}.`}
      >
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" size="sm" disabled={pending}>
              Cancelar plano
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Cancelar plano</AlertDialogTitle>
              <AlertDialogDescription>
                Você ainda poderá usar o Plano {TIER_LABEL[tier]}
                {periodEnd ? ` até ${periodEnd}` : ' até o fim do período pago'}. Ao final do
                período, o Negócio perde o acesso aos recursos do plano. Você perderá acesso a
                assinaturas, comissões, copiloto e relatórios — as unidades extras também deixam de
                ser cobradas.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Manter meu Plano {TIER_LABEL[tier]}</AlertDialogCancel>
              <AlertDialogAction onClick={confirmCancel} disabled={pending}>
                {pending ? 'Cancelando…' : 'Cancelar plano'}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SettingsItem>
    </SettingsGroup>
  )
}

function OnlineBookingItem({ usage }: { usage: { used: number; quota: number; missed: number } }) {
  const missed =
    usage.missed > 0
      ? ` · ${usage.missed} ${usage.missed === 1 ? 'tentativa recusada' : 'tentativas recusadas'} pelo limite. Com o Pro, a agenda online não tem limite.`
      : ''
  return (
    <SettingsItem
      label="Agenda online"
      description={`${Math.min(usage.used, usage.quota)} de ${usage.quota} agendamentos este mês${missed}`}
    >
      {usage.used >= usage.quota ? <Badge variant="destructive">Esgotada</Badge> : null}
    </SettingsItem>
  )
}
