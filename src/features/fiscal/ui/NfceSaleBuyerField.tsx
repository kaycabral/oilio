'use client'

import { linkSaleCustomer } from '@/features/fiscal/adapters/sale-customer.actions'
import type { SaleCustomer } from '@/features/fiscal/core/note-buyer'
import { NoteBuyerField } from '@/features/fiscal/ui/NoteBuyerField'
import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { toast } from 'sonner'

export type NoteSale = { unitId: string; customer: SaleCustomer | null }

/** @remarks The note field of a closed sale: a CPF that finds a customer links the sale right away (undo unlinks it). */
export function NfceSaleBuyerField({
  orderId,
  sale,
  value,
  onChange,
  label,
  required,
  disabled,
  hint,
}: {
  orderId: string
  sale: NoteSale
  value: string
  onChange: (value: string) => void
  label: string
  required: boolean
  disabled: boolean
  hint: React.ReactNode
}) {
  const router = useRouter()
  const [linked, setLinked] = useState<SaleCustomer | null>(null)
  const [undone, setUndone] = useState<string | null>(null)
  const [savedTaxId, setSavedTaxId] = useState<string | null>(null)
  const [linking, setLinking] = useState(false)
  const base = linked ?? (sale.customer?.id === undone ? null : sale.customer)
  const customer = base && savedTaxId && !base.taxId ? { ...base, taxId: savedTaxId } : base

  const onMatch = useCallback(
    (found: SaleCustomer) => {
      setLinking(true)
      void linkSaleCustomer({ orderId, customerId: found.id, expectedCustomerId: null })
        .catch(() => ({ ok: false as const, error: 'Não foi possível vincular o cliente' }))
        .then((result) => {
          setLinking(false)
          if (!result.ok) {
            toast.error(result.error)
            return
          }
          setUndone(null)
          setLinked(found)
          router.refresh()
        })
    },
    [orderId, router],
  )

  function undo() {
    if (!linked) return
    const customerId = linked.id
    setLinking(true)
    void linkSaleCustomer({ orderId, customerId: null, expectedCustomerId: customerId })
      .catch(() => ({ ok: false as const, error: 'Não foi possível desfazer' }))
      .then((result) => {
        setLinking(false)
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        setLinked(null)
        setUndone(customerId)
        router.refresh()
      })
  }

  return (
    <NoteBuyerField
      id="nfce-buyer"
      name="buyerTaxId"
      unitId={sale.unitId}
      value={value}
      onChange={onChange}
      customer={customer}
      linked={linked !== null}
      onMatch={onMatch}
      onUndoLink={undo}
      onCustomerSaved={setSavedTaxId}
      label={label}
      required={required}
      disabled={disabled || linking}
      hint={hint}
    />
  )
}
