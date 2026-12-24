'use client'

import { issueOrderInvoices } from '@/features/fiscal/adapters/order-invoices.actions'
import { NfseCustomerNameField } from '@/features/fiscal/ui/NfseCustomerNameField'
import { Button, FieldError, Input, Label } from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

export function OrderInvoicesForm({
  orderId,
  buyerRequired,
  defaultTaxId = '',
}: {
  orderId: string
  buyerRequired: boolean
  defaultTaxId?: string
}) {
  const [taxId, setTaxId] = useState(defaultTaxId)
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function onSubmit(formData: FormData) {
    setError(null)
    startTransition(async () => {
      const result = await issueOrderInvoices(formData)
      router.refresh()
      if (!result.ok) {
        setError(result.error)
        return
      }
      toast.success(result.message ?? 'Notas emitidas')
    })
  }

  return (
    <form
      action={onSubmit}
      className="flex flex-col gap-2 rounded-lg border p-4"
      aria-label="Emitir as notas da comanda"
    >
      <input type="hidden" name="orderId" value={orderId} />
      <input type="hidden" name="nfce" value="on" />
      <input type="hidden" name="nfse" value="on" />
      <h3 className="text-ui font-medium">Notas da comanda</h3>
      <p className="text-ui text-muted-foreground">
        A comanda tem produtos e serviços: emita a NFC-e e a NFS-e de uma vez.
      </p>
      <Label htmlFor="order-invoices-tax-id">
        {buyerRequired ? 'CPF ou CNPJ do comprador' : 'CPF ou CNPJ nas notas (opcional)'}
      </Label>
      <div className="flex gap-2">
        <Input
          autoComplete="off"
          id="order-invoices-tax-id"
          name="taxId"
          inputMode="numeric"
          value={taxId}
          onChange={(event) => setTaxId(event.target.value)}
          required={buyerRequired}
          aria-describedby={buyerRequired ? 'order-invoices-tax-id-hint' : undefined}
          disabled={pending}
        />
        <Button type="submit" pending={pending} pendingLabel="Emitindo…">
          Emitir NFC-e e NFS-e
        </Button>
      </div>
      <NfseCustomerNameField id="order-invoices-name" taxId={taxId} disabled={pending} />
      {buyerRequired ? (
        <p id="order-invoices-tax-id-hint" className="text-caption text-muted-foreground">
          Obrigatório: a venda passa do limite da unidade para nota sem identificação.
        </p>
      ) : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </form>
  )
}
