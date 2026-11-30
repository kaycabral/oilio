'use client'

import { Button, FloatingAction } from '@cbrl/design'
import { Plus } from 'lucide-react'
import { useFormStatus } from 'react-dom'

export function NewSaleButton() {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" disabled={pending}>
      {pending ? 'Abrindo…' : 'Nova venda'}
    </Button>
  )
}

export function NewSaleFloatingAction() {
  const { pending } = useFormStatus()
  return (
    <FloatingAction type="submit" disabled={pending}>
      <Plus aria-hidden /> {pending ? 'Abrindo…' : 'Nova venda'}
    </FloatingAction>
  )
}
