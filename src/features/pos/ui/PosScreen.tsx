'use client'

import { formatQuantityWithUnit, type PaymentMethod } from '@/domain'
import type { ScaleLabelLayout } from '@/domain/utils/scale-label'
import { noteBuyerTaxId } from '@/features/fiscal/core/note-buyer'
import { type PaymentRow } from '@/features/orders/core/sale-payment'
import { printSale } from '@/features/orders/ui/print-sale'
import { StockWarning, useStockShortages } from '@/features/orders/ui/SalePaymentFields'
import type { PosCustomerOption, PosNfce } from '@/features/pos/adapters/load-pos'
import type { PosRecentSale } from '@/features/pos/adapters/load-recent-sales'
import { completePosSale, type PosSaleResult } from '@/features/pos/adapters/pos.actions'
import {
  addToCart,
  cartTotals,
  editLineQuantity,
  EMPTY_CART,
  nextScanStep,
  removeLine,
  resolveScan,
  searchProducts,
  setLineQuantity,
  type PosProduct,
} from '@/features/pos/core/cart'
import { checkoutChangeCents, checkoutPayment } from '@/features/pos/core/checkout-payment'
import { newOfflineSale } from '@/features/pos/core/offline-sales'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Button, cn, Kbd } from '@cbrl/design'
import { CircleAlert, CircleCheck, ScanBarcode } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState, useTransition } from 'react'
import { CatalogNotice } from './CatalogNotice'
import { ClearSaleDialog } from './ClearSaleDialog'
import { OfflineSalesNotice } from './OfflineSalesNotice'
import { PosCart } from './PosCart'
import { NO_SALE_CUSTOMER, PosCustomer, type PosSaleCustomer } from './PosCustomer'
import { PosHeader } from './PosHeader'
import { PosPayment } from './PosPayment'
import { PosSearchResults } from './PosSearchResults'
import { printDanfe } from './print-danfe'
import { RecentSales } from './RecentSales'
import { SaleDone, type Completed } from './SaleDone'
import { useCheckoutShortcuts } from './use-checkout-shortcuts'
import { useKeptCart } from './use-kept-cart'
import { useOfflineSales } from './use-offline-sales'
import { usePosCatalog } from './use-pos-catalog'
import { usePosPreferences } from './use-pos-preferences'
import { useSaleInvoice } from './use-sale-invoice'

type Feedback = { tone: 'ok' | 'error'; text: string } | null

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
  nfce,
  canVoidSales,
  recentSales,
  customers,
}: {
  unitId: string
  unitName: string
  operatorName: string
  scaleLayout: ScaleLabelLayout
  nfce: PosNfce
  canVoidSales: boolean
  recentSales: readonly PosRecentSale[]
  customers: readonly PosCustomerOption[]
}) {
  const catalog = usePosCatalog(unitId)
  const products = catalog.products
  const [cart, setCart] = useKeptCart(unitId, products)
  const [flash, setFlash] = useState(0)
  const [query, setQuery] = useState('')
  const [feedback, setFeedback] = useState<Feedback>(null)
  const [method, setMethod] = useState<PaymentMethod | null>(null)
  const [received, setReceived] = useState('')
  const [split, setSplit] = useState<PaymentRow[] | null>(null)
  const [note, setNote] = useState('')
  const [saleCustomer, setSaleCustomer] = useState<PosSaleCustomer>(NO_SALE_CUSTOMER)
  const [completed, setCompleted] = useState<Completed | null>(null)
  const [recentOpen, setRecentOpen] = useState(false)
  const [selectedSale, setSelectedSale] = useState<string | null>(null)
  const [highlight, setHighlight] = useState(0)
  const [confirmClear, setConfirmClear] = useState(false)
  const [pending, startTransition] = useTransition()
  const scanRef = useRef<HTMLInputElement>(null)
  const prefs = usePosPreferences()
  const saleNote = useSaleInvoice(nfce.autoIssue)
  const offline = useOfflineSales(unitId, saleNote.onRecorded)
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
  const payment = checkoutPayment({
    totalCents: totals.totalCents,
    method,
    split,
    received,
    note,
  })
  const ready = totals.lineCount > 0 && payment !== null
  const shortages = useStockShortages(
    offline.online ? unitId : null,
    cart.lines.map((line) => ({ productId: line.productId, quantity: line.quantity })),
  )

  const focusScan = useCallback(() => {
    requestAnimationFrame(() => scanRef.current?.focus())
  }, [])

  useEffect(() => {
    focusScan()
  }, [focusScan])

  useEffect(() => {
    setHighlight(0)
  }, [query])

  function nextSale() {
    saleNote.reset()
    setCompleted(null)
    setFeedback(null)
    focusScan()
  }

  function openRecent(orderId: string | null) {
    setSelectedSale(orderId)
    setRecentOpen(true)
  }

  function add(product: PosProduct, quantity: number, labelTotalCents?: number) {
    if (completed) {
      saleNote.reset()
      setCompleted(null)
    }
    setCart((current) => addToCart(current, product, quantity, labelTotalCents))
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
      hasMethod: method !== null || split !== null,
      ready,
      catalogReady: catalog.status === 'ready',
    })
    if (step.kind === 'add') add(step.product, step.quantity, step.labelTotalCents)
    else if (step.kind === 'finish') finish()
    else if (step.kind === 'error') {
      if (step.clear) setQuery('')
      fail(step.text)
    }
  }

  function pickMethod(next: PaymentMethod) {
    if (totals.lineCount === 0) return
    setMethod(next)
    setSplit(null)
    if (next !== 'cash') setReceived('')
    focusScan()
  }

  function finish() {
    if (!ready || payment === null || pending) return
    const isSplit = payment.payments !== undefined
    const customerId = saleCustomer.customer?.id
    const buyerTaxId = nfce.enabled ? (noteBuyerTaxId(saleCustomer.buyer) ?? undefined) : undefined
    const snapshot = cart
    const sale = newOfflineSale({
      clientRef: crypto.randomUUID(),
      paymentMethod: payment.method,
      payments: payment.payments,
      cashReceivedCents: payment.cashReceivedCents,
      invoiceNote: payment.invoiceNote,
      customerId,
      buyerTaxId,
      soldAt: new Date(),
      totalCents: totals.totalCents,
      lines: snapshot.lines.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        displayedPriceCents: line.unitPriceCents,
        labelTotalCents: line.labelTotalCents,
      })),
    })
    const changeOf = (totalCents: number) => checkoutChangeCents(payment, totalCents)
    startTransition(async () => {
      let result: PosSaleResult | null = null
      if (navigator.onLine) {
        try {
          result = await completePosSale({
            clientRef: sale.clientRef,
            paymentMethod: sale.paymentMethod,
            payments: sale.payments,
            cashReceivedCents: sale.cashReceivedCents,
            invoiceNote: sale.invoiceNote,
            customerId,
            lines: sale.lines,
            totalCents: sale.totalCents,
          })
        } catch {
          result = null
        }
      }
      if (result !== null && !result.ok && result.retry !== true) {
        if (result.totalChanged) {
          setSplit(null)
          setReceived('')
          void catalog.refresh()
        }
        fail(result.error)
        return
      }
      saleNote.reset()
      if (result === null || !result.ok) {
        offline.keep(sale)
        setCompleted({
          orderId: null,
          clientRef: sale.clientRef,
          totalCents: sale.totalCents,
          method: sale.paymentMethod,
          split: isSplit,
          changeCents: changeOf(sale.totalCents),
        })
      } else {
        setCompleted({
          orderId: result.orderId,
          clientRef: sale.clientRef,
          totalCents: result.totalCents,
          method: result.paymentMethod,
          split: isSplit,
          changeCents: changeOf(result.totalCents),
          buyerTaxId,
        })
        if (nfce.autoIssue) saleNote.issue(result.orderId, buyerTaxId)
      }
      setCart(EMPTY_CART)
      setMethod(null)
      setReceived('')
      setSplit(null)
      setNote('')
      setSaleCustomer(NO_SALE_CUSTOMER)
      setFeedback(null)
      prefs.play('done')
      focusScan()
    })
  }

  function clearSale() {
    setCart(EMPTY_CART)
    setMethod(null)
    setReceived('')
    setSplit(null)
    setNote('')
    setSaleCustomer(NO_SALE_CUSTOMER)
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
    <div className="grid h-full grid-cols-1 grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-1">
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
          onRecentSales={() => openRecent(null)}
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
              nfce={nfce}
              invoice={saleNote.invoice}
              onIssue={() =>
                completed.orderId && saleNote.issue(completed.orderId, completed.buyerTaxId)
              }
              onPrint={(documentId) => void printDanfe(documentId)}
              onPrintReceipt={(orderId) => void printSale(orderId)}
              onOpenSale={openRecent}
              onNext={nextSale}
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
              onQuantityText={(index, raw) => {
                setCart((c) => editLineQuantity(c, index, raw))
                focusScan()
              }}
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

        <PosCustomer
          unitId={unitId}
          customers={customers}
          noteEnabled={nfce.enabled}
          value={saleCustomer}
          onChange={setSaleCustomer}
          disabled={pending || totals.lineCount === 0}
        />

        <PosPayment
          totalCents={totals.totalCents}
          method={method}
          received={received}
          disabled={pending || totals.lineCount === 0}
          onMethod={pickMethod}
          onReceived={setReceived}
          onQuickPick={focusScan}
          onSubmit={finish}
          split={split}
          onSplit={(rows) => {
            setSplit(rows)
            setReceived('')
          }}
          note={note}
          onNote={setNote}
        />

        <StockWarning shortages={shortages} />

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

      <RecentSales
        open={recentOpen}
        onOpenChange={(next) => {
          setRecentOpen(next)
          if (!next) focusScan()
        }}
        sales={recentSales}
        selectedId={selectedSale}
        onSelect={setSelectedSale}
        nfce={nfce}
        canVoidSales={canVoidSales}
        onPrint={(documentId) => void printDanfe(documentId)}
      />

      <ClearSaleDialog
        open={confirmClear}
        onOpenChange={setConfirmClear}
        lineCount={totals.lineCount}
        onConfirm={clearSale}
      />
    </div>
  )
}
