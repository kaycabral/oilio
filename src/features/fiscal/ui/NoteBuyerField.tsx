'use client'

import { findSaleCustomer, saveCustomerCpf } from '@/features/fiscal/adapters/sale-customer.actions'
import {
  maskNoteTaxId,
  noteBuyerPlan,
  saveOffer,
  type SaleCustomer,
} from '@/features/fiscal/core/note-buyer'
import { Button, Input, Label } from '@cbrl/design'
import { useEffect, useRef, useTransition } from 'react'
import { toast } from 'sonner'

/**
 * @remarks The one "CPF na nota" field of a sale (#485). Prefilled with the
 * customer's CPF/CNPJ; typed on a sale without customer, a CPF of a customer
 * of the unit links the sale (`onMatch`, shown with an undo); on a customer
 * without CPF it offers to save it, named after them. A different id only changes the note.
 */
export function NoteBuyerField({
  id,
  name,
  unitId,
  value,
  onChange,
  customer,
  linked,
  onMatch,
  onUndoLink,
  onCustomerSaved,
  label,
  required = false,
  disabled = false,
  hint,
}: {
  id: string
  name?: string
  unitId: string
  value: string
  onChange: (value: string) => void
  customer: SaleCustomer | null
  linked: boolean
  onMatch: (customer: SaleCustomer) => void
  onUndoLink: () => void
  onCustomerSaved: (taxId: string) => void
  label: string
  required?: boolean
  disabled?: boolean
  hint?: React.ReactNode
}) {
  const plan = noteBuyerPlan(customer, value)
  const lookedUp = useRef<string | null>(null)
  const [saving, startSaving] = useTransition()
  const lookupTaxId = plan.kind === 'lookup' ? plan.taxId : null
  const offer = saveOffer(plan, customer)

  useEffect(() => {
    if (lookupTaxId === null || lookedUp.current === lookupTaxId) return
    lookedUp.current = lookupTaxId
    let current = true
    void findSaleCustomer({ unitId, taxId: lookupTaxId })
      .catch(() => null)
      .then((result) => {
        if (current && result?.ok && result.customer) onMatch(result.customer)
      })
    return () => {
      current = false
    }
  }, [lookupTaxId, unitId, onMatch])

  function save(taxId: string) {
    if (!customer) return
    startSaving(async () => {
      const result = await saveCustomerCpf(customer.id, taxId)
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      onCustomerSaved(taxId)
      toast.success(`CPF salvo no cadastro de ${customer.name}`)
    })
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        autoComplete="off"
        inputMode="numeric"
        placeholder="CPF ou CNPJ"
        value={value}
        required={required}
        disabled={disabled}
        onChange={(event) => onChange(maskNoteTaxId(event.target.value))}
      />
      {hint}
      {linked && customer ? (
        <p className="text-caption text-muted-foreground flex flex-wrap items-center gap-1">
          <span role="status">Venda vinculada a {customer.name}.</span>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0"
            disabled={disabled}
            onClick={onUndoLink}
          >
            Desfazer
          </Button>
        </p>
      ) : null}
      {offer ? (
        <Button
          type="button"
          variant="link"
          size="sm"
          className="h-auto self-start p-0"
          disabled={disabled}
          pending={saving}
          pendingLabel="Salvando…"
          onClick={() => save(offer.taxId)}
        >
          {offer.label}
        </Button>
      ) : null}
    </div>
  )
}
