'use client'

import { PhoneInput } from '@/components/PhoneInput'
import { registerWalkInCustomer } from '@/features/customers/adapters/customers.actions'
import { Button, Input, Label } from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'

export function WalkInCustomerForm({ onDone }: { onDone?: () => void }) {
  const router = useRouter()
  const [name, setName] = useState('')
  const [mobile, setMobile] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  function onSubmit(e: React.FormEvent<HTMLFormElement>): void {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const result = await registerWalkInCustomer({ name, mobile })
      if (!result.ok) {
        setError(result.error)
        return
      }
      onDone?.()
      router.push(`/customers/${result.customerId}`)
    })
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-1">
        <Label htmlFor="walk-in-name" className="text-ui font-medium">
          Nome
        </Label>
        <Input
          id="walk-in-name"
          name="name"
          autoComplete="off"
          required
          minLength={2}
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="walk-in-whatsapp" className="text-ui font-medium">
          WhatsApp
        </Label>
        <PhoneInput id="walk-in-whatsapp" name="whatsapp" required onValueChange={setMobile} />
      </div>
      {error ? (
        <p role="alert" className="text-destructive text-ui">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? 'Cadastrando…' : 'Cadastrar cliente'}
      </Button>
    </form>
  )
}
