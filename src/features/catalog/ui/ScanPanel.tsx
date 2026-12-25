'use client'

import { formatQuantity } from '@/domain'
import {
  nameScannedItemAction,
  scanProductAction,
  scannedNamesAction,
  undoScanAction,
  type ScanRowResult,
} from '@/features/catalog/adapters/scan.actions'
import {
  isPlaceholderName,
  mergeScan,
  patchEntry,
  type ScanSessionEntry,
} from '@/features/catalog/core/scan'
import { Badge, Button, Checkbox, Input, Label, List } from '@cbrl/design'
import { ScanBarcode } from 'lucide-react'
import { useActionState, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useFormStatus } from 'react-dom'

const REFRESH_EVERY_MS = 4000
const REFRESH_ROUNDS = 15

function entryBadge(entry: ScanSessionEntry) {
  if (entry.pendingNcm) return <Badge variant="outline">Sem NCM</Badge>
  if (entry.priced) return undefined
  return <Badge variant="outline">Sem preço</Badge>
}

function SubmitButton({ label, busy }: { label: string; busy: string }) {
  const { pending } = useFormStatus()
  return (
    <Button type="submit" disabled={pending}>
      {pending ? busy : label}
    </Button>
  )
}

function useRowAction(
  action: (previous: ScanRowResult | null, formData: FormData) => Promise<ScanRowResult>,
  onDone: (result: Extract<ScanRowResult, { ok: true }>) => void,
) {
  const [result, formAction] = useActionState(action, null)
  const done = useRef(onDone)
  done.current = onDone
  useEffect(() => {
    if (result?.ok) done.current(result)
  }, [result])
  return { result, formAction }
}

function NameForm({
  gtin14,
  onDone,
}: {
  gtin14: string
  onDone: (result: Extract<ScanRowResult, { ok: true }>) => void
}) {
  const { result, formAction } = useRowAction(nameScannedItemAction, onDone)
  return (
    <form action={formAction} className="mt-2 flex items-center gap-2">
      <input type="hidden" name="gtin14" value={gtin14} />
      <Input name="name" aria-label="Nome do produto" placeholder="Dar nome" autoComplete="off" />
      <SubmitButton label="Salvar" busy="Salvando…" />
      {result !== null && !result.ok ? (
        <span role="alert" className="text-destructive text-sm">
          {result.error}
        </span>
      ) : null}
    </form>
  )
}

function UndoForm({
  gtin14,
  onDone,
}: {
  gtin14: string
  onDone: (result: Extract<ScanRowResult, { ok: true }>) => void
}) {
  const { formAction } = useRowAction(undoScanAction, onDone)
  return (
    <form action={formAction}>
      <input type="hidden" name="gtin14" value={gtin14} />
      <Button type="submit" variant="ghost" size="sm" aria-label="Desfazer a última leitura">
        −1
      </Button>
    </form>
  )
}

/**
 * @remarks "Escanear produtos": the code field keeps focus so a USB scanner (a
 * keyboard that types the code and Enter) registers one item per scan. Each
 * product is one row that moves to the top on every scan, with the session count,
 * the stock, a "−1" to undo a mistaken scan and, while the name is the
 * placeholder, a field to name it by hand. Placeholder names refresh on their own
 * once the lookup finds the product.
 */
export function ScanPanel() {
  const [result, formAction] = useActionState(scanProductAction, null)
  const [askPrice, setAskPrice] = useState(false)
  const [entries, setEntries] = useState<readonly ScanSessionEntry[]>([])
  const [refreshRound, setRefreshRound] = useState(0)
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
      setEntries((previous) => mergeScan(previous, result, Date.now()))
      setRefreshRound(0)
      formRef.current?.reset()
    }
    codeRef.current?.focus()
  }, [result])

  const pending = entries
    .filter((entry) => isPlaceholderName(entry.name, entry.gtin14))
    .map((entry) => entry.gtin14)
  const pendingKey = pending.join(',')

  useEffect(() => {
    if (pendingKey === '' || refreshRound >= REFRESH_ROUNDS) return
    const refresh = async () => {
      const names = await scannedNamesAction(pendingKey.split(','))
      setEntries((previous) =>
        Object.entries(names).reduce(
          (acc, [gtin14, name]) => patchEntry(acc, gtin14, { name }),
          previous,
        ),
      )
      setRefreshRound((round) => round + 1)
    }
    const timer = setTimeout(() => void refresh(), REFRESH_EVERY_MS)
    return () => clearTimeout(timer)
  }, [pendingKey, refreshRound])

  function onCodeKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter' || !askPrice) return
    event.preventDefault()
    priceRef.current?.focus()
  }

  function onNamed(row: Extract<ScanRowResult, { ok: true }>) {
    setEntries((previous) => patchEntry(previous, row.gtin14, { name: row.name }))
    codeRef.current?.focus()
  }

  function onUndone(row: Extract<ScanRowResult, { ok: true }>) {
    setEntries((previous) => {
      const entry = previous.find((item) => item.gtin14 === row.gtin14)
      return patchEntry(previous, row.gtin14, {
        stock: row.stock,
        sessionQuantity: Math.max(0, (entry?.sessionQuantity ?? 0) - 1),
      })
    })
    codeRef.current?.focus()
  }

  const latest = entries[0]?.gtin14
  const units = entries.reduce((sum, entry) => sum + entry.sessionQuantity, 0)
  const created = entries.filter((entry) => entry.created).length
  const unpriced = entries.filter((entry) => entry.created && !entry.priced).length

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
            placeholder="Escaneie ou digite o código"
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
            <Label htmlFor={ids.ask}>Informar preço a cada leitura</Label>
          </div>
          <SubmitButton label="Registrar" busy="Registrando…" />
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
          ? 'Os produtos escaneados aparecem aqui. Sem preço, o item fica fora da venda até você precificar.'
          : `${entries.length} produtos · ${formatQuantity(units)} unidades nesta sessão · ${created} novos · ${unpriced} sem preço`}
      </p>

      {entries.length > 0 ? (
        <List
          items={entries}
          getKey={(entry) => entry.gtin14}
          renderItem={(entry) => {
            const placeholder = isPlaceholderName(entry.name, entry.gtin14)
            return {
              icon: <ScanBarcode />,
              title: entry.name,
              badge: (
                <Badge
                  key={entry.flash}
                  variant={entry.gtin14 === latest ? 'success' : 'secondary'}
                  className={entry.gtin14 === latest ? 'animate-pulse' : undefined}
                >
                  +{formatQuantity(entry.sessionQuantity)}
                </Badge>
              ),
              description: (
                <>
                  {entry.code} · estoque {formatQuantity(entry.stock)}
                  {entry.created ? ' · novo' : ''}
                  {entry.pendingNcm ? (
                    <span className="block">
                      Informe o NCM para vender: o produto ficou inativo.
                    </span>
                  ) : null}
                  {placeholder ? (
                    <>
                      <span className="block">Buscando nome… ou dê um nome agora:</span>
                      <NameForm gtin14={entry.gtin14} onDone={onNamed} />
                    </>
                  ) : null}
                </>
              ),
              trailing: entryBadge(entry),
              actions: <UndoForm gtin14={entry.gtin14} onDone={onUndone} />,
            }
          }}
        />
      ) : null}
    </div>
  )
}
