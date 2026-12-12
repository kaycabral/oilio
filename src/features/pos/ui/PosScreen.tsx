'use client'

import { formatQuantityWithUnit, type PaymentMethod } from '@/domain'
import type { ScaleLabelLayout } from '@/domain/utils/scale-label'
import { completePosSale, type PosSaleResult } from '@/features/pos/adapters/pos.actions'
import {
  addToCart,
  cartSnapshot,
  cartTotals,
  EMPTY_CART,
  nextScanStep,
  removeLine,
  resolveScan,
  restoreCart,
  searchProducts,
  setLineQuantity,
  type Cart,
  type PosProduct,
} from '@/features/pos/core/cart'
import { newOfflineSale } from '@/features/pos/core/offline-sales'
import { toRoute } from '@/shared/routes'
import { formatBRLFromCents } from '@cbrl/br/money'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  cn,
  Kbd,
} from '@cbrl/design'
import { CircleAlert, CircleCheck, ScanBarcode } from 'lucide-react'
import Link from 'next/link'
import { useCallback, useEffect, useId, useMemo, useRef, useState, useTransition } from 'react'
import { CatalogNotice } from './CatalogNotice'
import { OfflineSalesNotice } from './OfflineSalesNotice'
import { PosCart } from './PosCart'
import { PosHeader } from './PosHeader'
import { cashCovers, PosPayment, receivedCentsOf } from './PosPayment'
import { PosSearchResults } from './PosSearchResults'
import { useCheckoutShortcuts } from './use-checkout-shortcuts'
import { useOfflineSales } from './use-offline-sales'
import { usePosCatalog } from './use-pos-catalog'
import { usePosPreferences } from './use-pos-preferences'

type Feedback = { tone: 'ok' | 'error'; text: string } | null

type Completed = {
  orderId: string | null
  clientRef: string
  totalCents: number
  method: PaymentMethod
  changeCents: number
}

const METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Dinheiro',
  pix: 'PIX',
  debit_card: 'Débito',
  credit_card: 'Crédito',
}

function cartKey(unitId: string): string {
  return `oilio:pos-cart:${unitId}`
}

function useKeptCart(unitId: string, products: readonly PosProduct[]) {
  const [cart, setCart] = useState<Cart>(EMPTY_CART)
  const restored = useRef(false)

  useEffect(() => {
    try {
      setCart(restoreCart(window.localStorage.getItem(cartKey(unitId)), products))
    } catch {
      setCart(EMPTY_CART)
    }
    restored.current = true
  }, [unitId, products])

  useEffect(() => {
    if (!restored.current) return
    try {
      if (cart.lines.length === 0) window.localStorage.removeItem(cartKey(unitId))
      else window.localStorage.setItem(cartKey(unitId), cartSnapshot(cart))
    } catch {
      return
    }
  }, [cart, unitId])

  return [cart, setCart] as const
}

/**
 * @remarks Supermarket-style checkout: the scan field always holds focus, so a
 * barcode scanner (a keyboard that types the code and Enter) adds one item per
 * read; text searches the catalog by name. F1–F4 pick the payment, Enter on the
 * empty field finishes the sale and the next scan starts a new one.
 */
export function PosScreen({
  unitId,
  unitName,
  operatorName,
  scaleLayout,
}: {
  unitId: string
  unitName: string
  operatorName: string
  scaleLayout: ScaleLabelLayout
}) {
  const catalog = usePosCatalog(unitId)
  const products = catalog.products
  const [cart, setCart] = useKeptCart(unitId, products)
  const [flash, setFlash] = useState(0)
  const [query, setQuery] = useState('')
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [method, setMethod] = useState<PaymentMethod | null>(null)
  const [received, setReceived] = useState('')
  const [completed, setCompleted] = useState<Completed | null>(null)
  const [highlight, setHighlight] = useState(0)
  const [confirmClear, setConfirmClear] = useState(false)
  const [pending, startTransition] = useTransition()
  const scanRef = useRef<HTMLInputElement>(null)
  const prefs = usePosPreferences()
  const offline = useOfflineSales(unitId)
  const ids = { scan: useId(), results: useId() }

  const totals = cartTotals(cart)
  const resolution = useMemo(
    () => resolveScan(query, products, scaleLayout),
    [query, products, scaleLayout],
  )
  const results = useMemo(
    () => (resolution?.kind === 'search' ? searchProducts(products, resolution.term) : []),
    [resolution, products],
  )
  const ready =
    totals.lineCount > 0 &&
    method !== null &&
    (method !== 'cash' || cashCovers(totals.totalCents, received))

  const focusScan = useCallback(() => {
    requestAnimationFrame(() => scanRef.current?.focus())
  }, [])

  useEffect(() => {
    focusScan()
  }, [focusScan])

  useEffect(() => {
    setHighlight(0)
  }, [query])

  function startNewSaleIfDone() {
    if (completed) setCompleted(null)
  }

  function add(product: PosProduct, quantity: number) {
    startNewSaleIfDone()
    setCart((current) => addToCart(current, product, quantity))
    setFlash((n) => n + 1)
    setQuery('')
    setFeedback({
      tone: 'ok',
      text: `${formatQuantityWithUnit(quantity, product.measureUnit)} × ${product.name} · ${formatBRLFromCents(product.priceCents)}`,
    })
    prefs.play('ok')
    focusScan()
  }

  function fail(text: string) {
    setFeedback({ tone: 'error', text })
    prefs.play('error')
    focusScan()
  }

  function submitScan() {
    const step = nextScanStep({
      resolution: query.trim() === '' ? null : resolution,
      results,
      highlight,
      hasLines: totals.lineCount > 0,
      hasMethod: method !== null,
      ready,
    })
    if (step.kind === 'add') add(step.product, step.quantity)
    else if (step.kind === 'finish') finish()
    else if (step.kind === 'error') {
      if (step.clear) setQuery('')
      fail(step.text)
    }
  }

  function pickMethod(next: PaymentMethod) {
    if (totals.lineCount === 0) return
    setMethod(next)
    if (next !== 'cash') setReceived('')
    focusScan()
  }

  function finish() {
    if (!ready || method === null || pending) return
    const receivedCents = method === 'cash' ? receivedCentsOf(received) : null
    const snapshot = cart
    const sale = newOfflineSale({
      clientRef: crypto.randomUUID(),
      paymentMethod: method,
      soldAt: new Date(),
      totalCents: totals.totalCents,
      lines: snapshot.lines.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        displayedPriceCents: line.unitPriceCents,
      })),
    })
    const changeOf = (totalCents: number) =>
      receivedCents === null ? 0 : Math.max(0, receivedCents - totalCents)
    startTransition(async () => {
      let result: PosSaleResult | null = null
      if (navigator.onLine) {
        try {
          result = await completePosSale({
            clientRef: sale.clientRef,
            paymentMethod: sale.paymentMethod,
            lines: sale.lines,
          })
        } catch {
          result = null
        }
      }
      if (result !== null && !result.ok && result.retry !== true) {
        fail(result.error)
        return
      }
      if (result === null || !result.ok) {
        offline.keep(sale)
        setCompleted({
          orderId: null,
          clientRef: sale.clientRef,
          totalCents: sale.totalCents,
          method: sale.paymentMethod,
          changeCents: changeOf(sale.totalCents),
        })
      } else {
        setCompleted({
          orderId: result.orderId,
          clientRef: sale.clientRef,
          totalCents: result.totalCents,
          method: result.paymentMethod,
          changeCents: changeOf(result.totalCents),
        })
      }
      setCart(EMPTY_CART)
      setMethod(null)
      setReceived('')
      setFeedback(null)
      prefs.play('done')
      focusScan()
    })
  }

  function clearSale() {
    setCart(EMPTY_CART)
    setMethod(null)
    setReceived('')
    setFeedback(null)
    setConfirmClear(false)
    focusScan()
  }

  useCheckoutShortcuts({
    onPayment: pickMethod,
    onEscape: () => {
      setQuery('')
      focusScan()
    },
    onRefocus: focusScan,
  })

  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-1">
      <section className="flex min-h-0 flex-col" aria-label="Venda em andamento">
        <OfflineSalesNotice
          online={offline.online}
          waiting={offline.waiting}
          rejected={offline.rejected}
          onRetry={offline.retry}
          onDiscard={offline.discard}
          onUndo={offline.undo}
        />
        <CatalogNotice status={catalog.status} />
        <PosHeader
          unitName={unitName}
          operatorName={operatorName}
          prefs={prefs}
          onKeyboardToggled={() => {
            scanRef.current?.blur()
            focusScan()
          }}
        />

        <div className="relative shrink-0 px-4 pt-4 pb-2 sm:px-6">
          <form
            onSubmit={(event) => {
              event.preventDefault()
              submitScan()
            }}
          >
            <label htmlFor={ids.scan} className="sr-only">
              Código de barras ou nome do produto
            </label>
            <div className="border-border bg-background focus-within:border-ring focus-within:ring-ring/30 flex h-16 items-center gap-3 rounded-2xl border px-4 shadow-xs transition focus-within:ring-4">
              <ScanBarcode aria-hidden="true" className="text-muted-foreground size-6 shrink-0" />
              <input
                ref={scanRef}
                id={ids.scan}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (results.length === 0) return
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    event.preventDefault()
                    const step = event.key === 'ArrowDown' ? 1 : -1
                    setHighlight((h) => (h + step + results.length) % results.length)
                  }
                }}
                inputMode={prefs.keyboardOn ? 'search' : 'none'}
                enterKeyHint="enter"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                role="combobox"
                aria-expanded={results.length > 0}
                aria-controls={ids.results}
                aria-activedescendant={
                  results.length > 0 ? `${ids.results}-${highlight}` : undefined
                }
                placeholder="Bipe o produto ou digite código, nome ou 3*código"
                className="placeholder:text-muted-foreground h-full min-w-0 flex-1 bg-transparent text-xl outline-none"
              />
              {query !== '' ? <Kbd className="hidden sm:inline-flex">Enter</Kbd> : null}
            </div>
          </form>

          <PosSearchResults
            id={ids.results}
            results={results}
            highlight={highlight}
            onHighlight={setHighlight}
            onPick={(product) =>
              add(product, resolution?.kind === 'search' ? resolution.quantity : 1)
            }
          />

          <p
            role="status"
            aria-live="polite"
            className={cn(
              'flex min-h-6 items-center gap-1.5 pt-2 text-sm',
              feedback?.tone === 'error' ? 'text-destructive' : 'text-muted-foreground',
            )}
          >
            {feedback ? (
              <>
                {feedback.tone === 'error' ? (
                  <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
                ) : (
                  <CircleCheck aria-hidden="true" className="text-success size-4 shrink-0" />
                )}
                <span className="truncate">{feedback.text}</span>
              </>
            ) : null}
          </p>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {completed && cart.lines.length === 0 ? (
            <SaleDone
              completed={completed}
              onNext={focusScan}
              onUndo={() => {
                offline.undo(completed.clientRef)
                setCompleted(null)
                setFeedback({ tone: 'ok', text: 'Venda desfeita' })
                focusScan()
              }}
            />
          ) : (
            <PosCart
              cart={cart}
              flash={flash}
              disabled={pending}
              onQuantity={(index, quantity) => setCart((c) => setLineQuantity(c, index, quantity))}
              onRemove={(index) => setCart((c) => removeLine(c, index))}
            />
          )}
        </div>
      </section>

      <aside
        aria-label="Pagamento"
        className="border-border-subtle bg-card flex flex-col gap-4 border-t p-4 sm:px-6 lg:gap-5 lg:border-t-0 lg:border-l lg:py-6"
      >
        <div>
          <p className="text-muted-foreground text-sm">
            Total
            {totals.lineCount > 0
              ? ` · ${totals.itemCount.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} ${totals.itemCount === 1 ? 'item' : 'itens'}`
              : ''}
          </p>
          <p
            className="text-4xl leading-tight font-semibold tracking-tight tabular-nums lg:text-6xl"
            aria-live="polite"
          >
            {formatBRLFromCents(totals.totalCents)}
          </p>
        </div>

        <PosPayment
          totalCents={totals.totalCents}
          method={method}
          received={received}
          disabled={pending || totals.lineCount === 0}
          onMethod={pickMethod}
          onReceived={setReceived}
          onQuickPick={focusScan}
          onSubmit={finish}
        />

        <div className="mt-auto flex flex-col gap-2">
          <Button
            type="button"
            size="lg"
            className="h-14 text-base"
            disabled={!ready}
            pending={pending}
            pendingLabel="Finalizando…"
            onClick={finish}
          >
            Finalizar venda
            <Kbd className="bg-primary-foreground/15 text-primary-foreground ml-1 hidden lg:inline-flex">
              Enter
            </Kbd>
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="text-muted-foreground"
            disabled={pending || totals.lineCount === 0}
            onClick={() => setConfirmClear(true)}
          >
            Cancelar venda
          </Button>
        </div>
      </aside>

      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancelar esta venda?</AlertDialogTitle>
            <AlertDialogDescription>
              Os {totals.lineCount} itens lidos saem da tela. Nada foi cobrado nem baixado do
              estoque.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={clearSale}>
              Cancelar venda
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function SaleDone({
  completed,
  onNext,
  onUndo,
}: {
  completed: Completed
  onNext: () => void
  onUndo: () => void
}) {
  const [confirmUndo, setConfirmUndo] = useState(false)
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <span className="bg-success-muted text-success flex size-16 items-center justify-center rounded-full">
        <CircleCheck aria-hidden="true" className="size-8" />
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">
          {completed.orderId === null ? 'Venda guardada' : 'Venda concluída'}
        </h2>
        <p className="text-muted-foreground tabular-nums">
          {formatBRLFromCents(completed.totalCents)} · {METHOD_LABEL[completed.method]}
        </p>
      </div>
      {completed.changeCents > 0 ? (
        <div className="bg-success-muted text-success-muted-foreground rounded-2xl px-6 py-3">
          <p className="text-sm">Troco</p>
          <p className="text-4xl font-semibold tabular-nums">
            {formatBRLFromCents(completed.changeCents)}
          </p>
        </div>
      ) : null}
      <p className="text-muted-foreground text-sm">
        Bipe o próximo produto para começar outra venda.
      </p>
      {completed.orderId === null ? (
        <>
          <p className="text-muted-foreground max-w-xs text-sm">
            Sem internet agora. A venda será registrada sozinha quando a conexão voltar, e a nota
            poderá ser emitida em seguida.
          </p>
          <Button
            type="button"
            size="sm"
            variant={confirmUndo ? 'destructive' : 'ghost'}
            onClick={() => (confirmUndo ? onUndo() : setConfirmUndo(true))}
          >
            {confirmUndo ? 'Confirmar: desfazer venda' : 'Desfazer venda'}
          </Button>
        </>
      ) : (
        <Button asChild variant="outline" size="sm" onClick={onNext}>
          <Link href={toRoute(`/orders/${completed.orderId}`)}>Ver venda e emitir nota</Link>
        </Button>
      )}
    </div>
  )
}
