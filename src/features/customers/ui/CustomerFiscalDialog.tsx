'use client'

import {
  registerFiscalCustomer,
  saveCustomerFiscal,
} from '@/features/customers/adapters/customer-fiscal.actions'
import {
  EMPTY_CUSTOMER_PROFILE,
  type CustomerProfile,
} from '@/features/customers/core/customer-profile'
import { CustomerFiscalFields } from '@/features/customers/ui/CustomerFiscalFields'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Field,
  FieldError,
  FieldLabel,
  Input,
} from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useId, useState, useTransition } from 'react'
import { toast } from 'sonner'

type Target = { id: string; name: string; profile: CustomerProfile }

export function CustomerFiscalDialog({
  orderId,
  customer,
  triggerLabel,
  onSaved,
}: {
  orderId: string
  customer: Target | null
  triggerLabel: string
  onSaved: (customerId: string) => void
}) {
  const uid = useId()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function onSubmit(formData: FormData): void {
    setError(null)
    formData.set('orderId', orderId)
    if (customer) formData.set('customerId', customer.id)
    startTransition(async () => {
      const result = customer
        ? await saveCustomerFiscal(formData)
        : await registerFiscalCustomer(formData)
      if (!result.ok) {
        setError(result.error)
        return
      }
      if (result.id) onSaved(result.id)
      toast.success(result.message ?? 'Cliente salvo')
      setOpen(false)
      router.refresh()
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        setError(null)
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {customer ? `Dados fiscais de ${customer.name}` : 'Novo cliente'}
          </DialogTitle>
          <DialogDescription>
            {customer
              ? 'Ficam salvos no cadastro do cliente para as próximas notas.'
              : 'Uma empresa que compra é cliente: informe o CNPJ e o resto vem da Receita.'}
          </DialogDescription>
        </DialogHeader>
        <form action={onSubmit} className="flex flex-col gap-4">
          <fieldset disabled={pending} className="flex flex-col gap-4">
            {customer ? null : (
              <Field>
                <FieldLabel htmlFor={`${uid}-name`}>Nome</FieldLabel>
                <Input
                  id={`${uid}-name`}
                  name="name"
                  autoComplete="off"
                  maxLength={120}
                  placeholder="Para empresa, pode deixar em branco"
                />
              </Field>
            )}
            <CustomerFiscalFields
              profile={customer?.profile ?? EMPTY_CUSTOMER_PROFILE}
              addressRequired
            />
          </fieldset>
          {error ? <FieldError>{error}</FieldError> : null}
          <DialogFooter>
            <Button type="submit" pending={pending} pendingLabel="Salvando…">
              Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
