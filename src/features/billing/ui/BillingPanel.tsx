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
  SettingsGroup,
  SettingsItem,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@cbrl/design'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'

const TIER_LABEL: Record<Tier, string> = {
  free: 'Grátis',
  pro: 'Pro',
  advanced: 'Avançado',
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
  unitQuantity: number
  unitCount: number
  orgName: string | null
  currentPeriodEnd: string | null
  cancelAtPeriodEnd: boolean
  hasStripeCustomer: boolean
  canManageBilling: boolean
  paymentMethod: PaymentMethodSummary | null
  invoices: InvoiceSummary[]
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
  unitQuantity,
  unitCount,
  orgName,
  currentPeriodEnd,
  cancelAtPeriodEnd,
  hasStripeCustomer,
  canManageBilling,
  paymentMethod,
  invoices,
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
      />
    )
  }

  const contextLine = [
    orgName,
    `${unitCount} ${unitCount === 1 ? 'unidade' : 'unidades'}`,
    periodEnd ? `${cancelAtPeriodEnd ? 'acesso até' : 'renova em'} ${periodEnd}` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <div className="grid gap-8">
      <SettingsGroup title="Plano">
        <SettingsItem
          label={
            <span className="flex flex-wrap items-center gap-2">
              Plano {TIER_LABEL[tier]}
              <Badge variant={cancelAtPeriodEnd ? 'outline' : 'default'}>
                {cancelAtPeriodEnd ? 'Cancela no fim do ciclo' : (STATUS_LABEL[status] ?? status)}
              </Badge>
            </span>
          }
          description={
            <>
              {contextLine}
              {unitQuantity !== unitCount ? (
                <>
                  <br />
                  Stripe cobra {unitQuantity} {unitQuantity === 1 ? 'unidade' : 'unidades'} — ajusta
                  no próximo ciclo.
                </>
              ) : null}
            </>
          }
        >
          {canManageBilling ? (
            <Button variant="secondary" size="sm" onClick={openPortal} disabled={pending}>
              {pending ? 'Abrindo…' : 'Ajustar plano'}
            </Button>
          ) : undefined}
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
    </div>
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
        <SettingsItem
          label="Nenhum cartão salvo."
          description={
            canManageBilling ? 'Adicione um pelo portal de cobrança ("Ajustar plano").' : undefined
          }
        />
      )}
    </SettingsGroup>
  )
}

function InvoicesGroup({ invoices }: { invoices: InvoiceSummary[] }) {
  return (
    <SettingsGroup title="Faturas">
      {invoices.length > 0 ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Data</TableHead>
              <TableHead>Total</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Fatura</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invoices.map((inv) => (
              <TableRow key={inv.id}>
                <TableCell>{formatDate(inv.date)}</TableCell>
                <TableCell className="tabular-nums">
                  {formatAmount(inv.amount, inv.currency)}
                </TableCell>
                <TableCell className={inv.status === 'paid' ? 'text-success' : ''}>
                  {INVOICE_STATUS_LABEL[inv.status] ?? inv.status}
                </TableCell>
                <TableCell className="text-right">
                  {inv.hostedUrl ? (
                    <a
                      href={inv.hostedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline"
                    >
                      Ver
                    </a>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <SettingsItem label="Nenhuma fatura ainda." />
      )}
    </SettingsGroup>
  )
}

function SubscribeCard({
  canManageBilling,
  cycle,
  onCycle,
  onSubscribe,
  pending,
}: {
  canManageBilling: boolean
  cycle: BillingCycle
  onCycle: (c: BillingCycle) => void
  onSubscribe: (t: Exclude<Tier, 'free'>) => void
  pending: boolean
}) {
  return (
    <SettingsGroup title="Assinar um plano">
      <SettingsItem
        label={
          <span className="flex flex-wrap items-center gap-2">
            Plano Grátis
            <Badge variant="outline">Ativo</Badge>
          </span>
        }
        description="Desbloqueie assinaturas, comissões, copiloto e relatórios. Você só paga pelas unidades que usar."
      />
      {canManageBilling ? (
        <>
          <SettingsItem label="Ciclo">
            <span className="flex gap-2">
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
            </span>
          </SettingsItem>
          <SettingsItem label="Pro">
            <Button size="sm" onClick={() => onSubscribe('pro')} disabled={pending}>
              {pending ? 'Redirecionando…' : 'Assinar o Pro'}
            </Button>
          </SettingsItem>
          <SettingsItem label="Avançado">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onSubscribe('advanced')}
              disabled={pending}
            >
              {pending ? 'Redirecionando…' : 'Assinar o Avançado'}
            </Button>
          </SettingsItem>
        </>
      ) : (
        <SettingsItem label="Peça ao dono do Negócio para assinar um plano." />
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
              <AlertDialogAction asChild>
                <Button variant="destructive" onClick={confirmCancel} disabled={pending}>
                  {pending ? 'Cancelando…' : 'Cancelar plano'}
                </Button>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SettingsItem>
    </SettingsGroup>
  )
}
