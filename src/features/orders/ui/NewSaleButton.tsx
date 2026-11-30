'use client'

import { createOrderFormAction } from '@/features/orders/adapters/orders.actions'
import { Button } from '@cbrl/design'
import type { ComponentProps } from 'react'
import { useFormStatus } from 'react-dom'

export function NewSaleButton() {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" disabled={pending}>
      {pending ? 'Abrindo…' : 'Nova venda'}
    </Button>
  )
}

function PendingSubmit(props: ComponentProps<'button'>) {
  const { pending } = useFormStatus()
  return <button {...props} type="submit" disabled={pending} aria-busy={pending} />
}

export function NewSaleSubmit(props: ComponentProps<'button'>) {
  return (
    <form action={createOrderFormAction} className="contents">
      <PendingSubmit {...props} />
    </form>
  )
}
