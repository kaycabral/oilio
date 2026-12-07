'use client'

import { formatQuantity } from '@/domain'
import { scanProductAction } from '@/features/catalog/adapters/scan.actions'
import type { ScanResult } from '@/features/catalog/core/scan'
import { Badge, Button, Checkbox, Input, Label, List } from '@cbrl/design'
import { ScanBarcode } from 'lucide-react'
import { useActionState, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useFormStatus } from 'react-dom'

type Entry = Extract<ScanResult, { ok: true }> & { readonly key: number }

function SubmitButton() {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" disabled={pending}>
      {pending ? 'Registrando…' : 'Registrar'}
    </Button>
  )
}

/**
 * @remarks "Bipar produtos": the code field keeps focus so a USB scanner (a
 * keyboard that types the code and Enter) registers one item per scan. With
 * "Informar preço" on, Enter in the code moves to the price field and Enter there
 * registers; quantity defaults to 1.
 */
export function ScanPanel() {
  const [result, formAction] = useActionState(scanProductAction, null)
  const [askPrice, setAskPrice] = useState(false)
  const [entries, setEntries] = useState<readonly Entry[]>([])
  const formRef = useRef<HTMLFormElement>(null)
  const codeRef = useRef<HTMLInputElement>(null)
  const priceRef = useRef<HTMLInputElement>(null)
  const ids = { code: useId(), quantity: useId(), price: useId(), ask: useId() }

  useEffect(() => {
    codeRef.current?.focus()
  }, [])

  useEffect(() => {
    if (result === null) return
    if (result.ok) {
      setEntries((previous) => [{ ...result, key: Date.now() }, ...previous].slice(0, 50))
      formRef.current?.reset()
    }
    codeRef.current?.focus()
  }, [result])

  function onCodeKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || !askPrice) return
    event.preventDefault()
    priceRef.current?.focus()
  }

  const created = entries.filter((entry) => entry.outcome === 'created').length
  const unpriced = entries.filter((entry) => !entry.priced && entry.outcome === 'created').length

  return (
    <div className="flex flex-col gap-6">
      <form ref={formRef} action={formAction} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Label htmlFor={ids.code}>Código de barras</Label>
          <Input
            ref={codeRef}
            id={ids.code}
            name="code"
            inputMode="numeric"
            autoComplete="off"
            required
            placeholder="Bipe ou digite o código"
            onKeyDown={onCodeKeyDown}
          />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={ids.quantity}>Quantidade</Label>
            <Input
              id={ids.quantity}
              name="quantity"
              inputMode="decimal"
              defaultValue="1"
              autoComplete="off"
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor={ids.price}>Preço de venda</Label>
            <Input
              ref={priceRef}
              id={ids.price}
              name="price"
              inputMode="decimal"
              autoComplete="off"
              placeholder="Opcional"
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Checkbox
              id={ids.ask}
              checked={askPrice}
              onCheckedChange={(checked) => setAskPrice(checked === true)}
            />
            <Label htmlFor={ids.ask}>Informar preço a cada bipe</Label>
          </div>
          <SubmitButton />
        </div>
        {result !== null && !result.ok ? (
          <p role="alert" className="text-destructive text-sm">
            {result.code ? `${result.code}: ` : ''}
            {result.error}
          </p>
        ) : null}
      </form>

      <p className="text-muted-foreground text-sm" aria-live="polite">
        {entries.length === 0
          ? 'Os produtos bipados aparecem aqui. Sem preço, o item fica fora da venda até você precificar.'
          : `${entries.length} bipes nesta sessão · ${created} novos · ${unpriced} sem preço`}
      </p>

      {entries.length > 0 ? (
        <List
          items={entries}
          getKey={(entry) => entry.key}
          renderItem={(entry) => ({
            icon: <ScanBarcode />,
            title: entry.name,
            badge:
              entry.outcome === 'created' ? <Badge variant="secondary">Novo</Badge> : undefined,
            description: `${entry.code} · +${formatQuantity(entry.quantity)} · estoque ${formatQuantity(entry.stock)}`,
            trailing: entry.priced ? undefined : <Badge variant="outline">Sem preço</Badge>,
          })}
        />
      ) : null}
    </div>
  )
}
