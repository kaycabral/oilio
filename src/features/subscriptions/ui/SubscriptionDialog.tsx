'use client'

import { SearchCombobox, type SearchComboboxOption } from '@/components/search-combobox'
import { BILLING_CYCLES, type BillingCycle } from '@/domain'
import type {
  CustomerLite,
  PlanLite,
} from '@/features/subscriptions/adapters/load-subscription-form'
import { createSubscription } from '@/features/subscriptions/adapters/subscriptions.actions'
import { isBillingCycle } from '@/features/subscriptions/core/subscription-form'
import { toRoute } from '@/shared/routes'
import { formatBRLFromCents } from '@cbrl/br/money'
import { formatBrazilPhone } from '@cbrl/br/phone'
import {
  Button,
  CreateDialog,
  DateField,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  RadioCard,
  RadioCardGroup,
  SegmentedControl,
  SegmentedControlItem,
} from '@cbrl/design'
import { Repeat, UserPlus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useRef, useState, useTransition } from 'react'
import { toast } from 'sonner'

const CYCLE_LABELS: Record<BillingCycle, string> = {
  monthly: 'Mensal',
  quarterly: 'Trimestral',
  semiannual: 'Semestral',
  annual: 'Anual',
}

const CYCLE_EVERY: Record<BillingCycle, string> = {
  monthly: 'todo mês',
  quarterly: 'a cada 3 meses',
  semiannual: 'a cada 6 meses',
  annual: 'todo ano',
}

function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function formatIsoDate(iso: string): string {
  const [y, m, d] = iso.split('-')
  return y && m && d ? `${d}/${m}/${y}` : ''
}

export function SubscriptionDialog({
  open,
  onOpenChange,
  customers,
  plans,
  onNewCustomer,
  onNewPlan,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  customers: CustomerLite[]
  plans: PlanLite[]
  onNewCustomer?: () => void
  onNewPlan: () => void
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const submitting = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [customerId, setCustomerId] = useState('')
  const [planId, setPlanId] = useState(plans.length === 1 ? (plans[0]?.id ?? '') : '')
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(
    plans.length === 1 ? (plans[0]?.billingCycle ?? 'monthly') : 'monthly',
  )
  const [startAt, setStartAt] = useState(todayIso())
  const plan = plans.find((p) => p.id === planId)

  const customerOptions = useMemo<SearchComboboxOption[]>(
    () =>
      customers.map((c) => ({
        value: c.id,
        label: c.name,
        detail: c.mobile ? formatBrazilPhone(c.mobile) : undefined,
        keywords: c.mobile ? [c.mobile] : [],
      })),
    [customers],
  )

  function onSubmit(formData: FormData): void {
    if (submitting.current) return
    submitting.current = true
    setError(null)
    startTransition(async () => {
      const res = await createSubscription(formData)
      submitting.current = false
      if (!res.ok) {
        setError(res.error)
        return
      }
      onOpenChange(false)
      toast.success('Assinatura criada', {
        action: {
          label: 'Abrir',
          onClick: () => router.push(toRoute(`/subscriptions/${res.subscriptionId}`)),
        },
      })
      router.refresh()
    })
  }

  const missing = missingSetup(plans, customers)
  if (missing) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nova assinatura</DialogTitle>
          </DialogHeader>
          {missing === 'plans' ? (
            <EmptyState
              icon={<Repeat />}
              title="Crie um plano primeiro"
              description="A assinatura cobra um plano do cliente de forma recorrente."
              actionSlot={
                <Button
                  type="button"
                  onClick={() => {
                    onOpenChange(false)
                    onNewPlan()
                  }}
                >
                  Novo plano
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={<UserPlus />}
              title="Cadastre um cliente primeiro"
              description="Nenhum cliente nesta unidade ainda."
              actionSlot={
                onNewCustomer ? (
                  <Button type="button" onClick={onNewCustomer}>
                    Novo cliente
                  </Button>
                ) : undefined
              }
            />
          )}
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <CreateDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Nova assinatura"
      onSubmit={onSubmit}
      canSubmit={customerId !== '' && plan !== undefined && startAt !== ''}
      pending={pending}
      submitLabel="Criar assinatura"
    >
      <Field>
        <FieldLabel htmlFor="subscription-customer" required>
          Cliente
        </FieldLabel>
        <SearchCombobox
          id="subscription-customer"
          name="customerId"
          options={customerOptions}
          value={customerId}
          onValueChange={setCustomerId}
          placeholder="Escolher cliente…"
          searchPlaceholder="Nome ou celular"
          emptyLabel="Nenhum cliente encontrado."
        />
      </Field>

      <Field>
        <FieldLabel required>Plano</FieldLabel>
        <RadioCardGroup
          name="planId"
          value={planId}
          onValueChange={(value) => {
            setPlanId(value)
            const next = plans.find((p) => p.id === value)
            if (next) setBillingCycle(next.billingCycle)
          }}
          aria-label="Plano"
          className="grid gap-2 sm:grid-cols-2"
        >
          {plans.map((p) => (
            <RadioCard
              key={p.id}
              value={p.id}
              title={p.name}
              description={`${formatBRLFromCents(p.priceCents)} · ${CYCLE_LABELS[p.billingCycle]}`}
            />
          ))}
        </RadioCardGroup>
      </Field>
      <input type="hidden" name="displayedPriceCents" value={plan?.priceCents ?? ''} />

      <div className="flex flex-col gap-4">
        <Field>
          <FieldLabel>Cobrança</FieldLabel>
          <SegmentedControl
            value={billingCycle}
            onValueChange={(value) => {
              if (isBillingCycle(value)) setBillingCycle(value)
            }}
            aria-label="Ciclo de cobrança"
          >
            {BILLING_CYCLES.map((c) => (
              <SegmentedControlItem key={c} value={c}>
                {CYCLE_LABELS[c]}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
          <input type="hidden" name="billingCycle" value={billingCycle} />
        </Field>
        <Field className="sm:max-w-56">
          <FieldLabel htmlFor="subscription-start" required>
            Início
          </FieldLabel>
          <DateField
            id="subscription-start"
            name="startAt"
            value={startAt}
            onValueChange={setStartAt}
            required
          />
        </Field>
      </div>

      {plan ? (
        <FieldDescription>
          {formatBRLFromCents(plan.priceCents)} {CYCLE_EVERY[billingCycle]}
          {startAt ? `, a partir de ${formatIsoDate(startAt)}` : ''}.
        </FieldDescription>
      ) : null}

      {error ? <FieldError>{error}</FieldError> : null}
    </CreateDialog>
  )
}

function missingSetup(plans: PlanLite[], customers: CustomerLite[]): 'plans' | 'customers' | null {
  if (plans.length === 0) return 'plans'
  if (customers.length === 0) return 'customers'
  return null
}
