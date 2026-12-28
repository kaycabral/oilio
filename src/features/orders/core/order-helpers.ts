import {
  type AccessKind,
  type CatalogItem,
  type Commission,
  DEFAULT_MEASURE_UNIT,
  type ItemCommission,
  MAX_ITEM_QUANTITY,
  type MeasureUnit,
  type MemberServiceCommission,
  type OperationalStatus,
  type Order,
  type OrderItem,
  type OrderItemKind,
  PAYMENT_METHODS,
  type PaymentMethod,
  catalogItemTerms,
  computeItemLineTotal,
  computeOrderTotals,
  finalPriceProblem,
  hasStartingPrice,
  isCatalogProduct,
  isCatalogService,
  isOperational,
  isPricePending,
  lawfulPriceCents,
  measureUnitOf,
  normalizeItemQuantity,
  reachesCommissionMin,
  resolveItemCommission,
} from '@/domain'
import { labelTotalFits } from '@/domain/utils/scale-label'
import { formString } from '@/shared/form-data'

export type ParsedItem = {
  kind: OrderItemKind
  refId: string
  quantity: number
  attributedUserId: string
  displayedPriceCents: number | null
  labelTotalCents?: number | undefined
  finalPriceCents?: number | undefined
  soldOffline?: boolean | undefined
}

export function parseItemForm(formData: FormData): ParsedItem | string {
  const kindRaw = formString(formData, 'kind')
  if (kindRaw !== 'service' && kindRaw !== 'product') return 'Tipo de item inválido'
  const refId = formString(formData, 'refId').trim()
  if (!refId) return kindRaw === 'service' ? 'Serviço é obrigatório' : 'Produto é obrigatório'

  const qty = Number(formData.get('quantity'))
  if (!Number.isFinite(qty) || qty <= 0 || qty > MAX_ITEM_QUANTITY) return 'Quantidade inválida'
  if (kindRaw === 'service' && qty !== 1) {
    return 'Serviço sempre tem quantidade 1 — adicione outro item se precisar'
  }

  const attributedUserId = formString(formData, 'attributedUserId').trim()

  const displayedRaw = formString(formData, 'displayedPriceCents').trim()
  let displayedPriceCents: number | null = null
  if (displayedRaw) {
    const n = Number(displayedRaw)
    if (!Number.isInteger(n) || n < 0) return 'Preço exibido inválido'
    displayedPriceCents = n
  }

  return {
    kind: kindRaw,
    refId,
    quantity: qty,
    attributedUserId,
    displayedPriceCents,
  }
}

function catalogItemProblem(
  item: CatalogItem | null,
  parsed: ParsedItem,
  unitId: string,
): string | null {
  const kind = parsed.kind
  const isService = kind === 'service'
  if (!item || item.unitId !== unitId)
    return isService ? 'Serviço não encontrado' : 'Produto não encontrado'
  if (isService && !isCatalogService(item)) return 'Item não é um serviço'
  if (!isService && !isCatalogProduct(item)) return 'Item não é um produto'
  if (parsed.soldOffline !== true && (!item.active || item.archivedAt)) {
    return isService ? 'Serviço descontinuado' : 'Produto descontinuado'
  }
  return null
}

function quantityProblem(parsed: ParsedItem, measureUnit: MeasureUnit | null): string {
  if (parsed.kind === 'service') {
    return 'Serviço sempre tem quantidade 1 — adicione outro item se precisar'
  }
  return measureUnit && measureUnit !== 'un' && !Number.isInteger(parsed.quantity)
    ? 'Quantidade inválida para a unidade do produto'
    : 'Quantidade inválida'
}

/** @remarks The label's printed price is what the customer pays, unless the price per kg dropped since it was printed: then the lower price is applied to the weight. */
function labelTotalOf(
  parsed: ParsedItem,
  quantity: number,
  unitPriceCents: number,
): Pick<OrderItem, 'labelTotalCents'> | string {
  const { labelTotalCents } = parsed
  if (labelTotalCents === undefined || parsed.displayedPriceCents !== unitPriceCents) return {}
  return labelTotalFits(labelTotalCents, { quantity, unitPriceCents })
    ? { labelTotalCents }
    : 'O preço da etiqueta não confere com o peso'
}

export function snapshotCatalogItem(
  item: CatalogItem | null,
  parsed: ParsedItem,
  unitId: string,
): Omit<OrderItem, 'id'> | string {
  const problem = catalogItemProblem(item, parsed, unitId)
  if (problem !== null || !item) return problem ?? 'Item não encontrado'
  const measureUnit = isCatalogProduct(item) ? measureUnitOf(item) : null
  const quantity = normalizeItemQuantity(
    parsed.quantity,
    measureUnit ?? DEFAULT_MEASURE_UNIT,
    parsed.kind === 'service',
  )
  if (quantity === null) return quantityProblem(parsed, measureUnit)
  const resolved = catalogItemTerms(item)
  if (hasStartingPrice(item)) return startingPriceLine(item, parsed, resolved)
  const unitPriceCents =
    parsed.soldOffline === true && parsed.displayedPriceCents !== null
      ? parsed.displayedPriceCents
      : lawfulPriceCents(parsed.displayedPriceCents, resolved.priceCents)
  const label = labelTotalOf(parsed, quantity, unitPriceCents)
  if (typeof label === 'string') return label
  return {
    kind: parsed.kind,
    refId: item.id,
    name: item.name,
    quantity,
    ...(measureUnit ? { measureUnit } : {}),
    unitPriceCents,
    ...label,
    commission: resolved.commission,
    ...(resolved.commissionMinTotalCents === null
      ? {}
      : { commissionMinTotalCents: resolved.commissionMinTotalCents }),
    attributedUserId: parsed.attributedUserId,
  }
}

/** @remarks The starting-price fields of a line opened at `startingPriceCents` (e.g. from an appointment): still waiting for its final value. */
export function openStartingPrice(
  item: CatalogItem,
  startingPriceCents: number,
): Pick<OrderItem, 'startingPriceCents' | 'priceConfirmed'> {
  return hasStartingPrice(item) ? { startingPriceCents, priceConfirmed: false } : {}
}

function startingPriceLine(
  item: CatalogItem,
  parsed: ParsedItem,
  resolved: ReturnType<typeof catalogItemTerms>,
): Omit<OrderItem, 'id'> | string {
  const startingPriceCents = resolved.priceCents
  const final = parsed.finalPriceCents
  if (final !== undefined) {
    const problem = finalPriceProblem(startingPriceCents, final)
    if (problem !== null) return problem
  }
  return {
    kind: parsed.kind,
    refId: item.id,
    name: item.name,
    quantity: 1,
    unitPriceCents: final ?? startingPriceCents,
    startingPriceCents,
    priceConfirmed: final !== undefined,
    commission: resolved.commission,
    attributedUserId: parsed.attributedUserId,
  }
}

export function recalcAndPatch(
  items: OrderItem[],
  discountCents: number,
): Partial<Order> & { updatedAt: string } {
  const totals = computeOrderTotals(items, discountCents)
  return {
    items,
    discountCents,
    subtotalCents: totals.subtotalCents,
    totalCents: totals.totalCents,
    updatedAt: new Date().toISOString(),
  }
}

export function parsePaymentMethod(raw: string): PaymentMethod | null {
  return PAYMENT_METHODS.find((method) => method === raw) ?? null
}

export function validateClosableItems(items: OrderItem[]): string | null {
  if (items.length === 0) return 'Venda vazia — adicione pelo menos um item'
  for (const item of items) {
    if (!item.attributedUserId) return `Item "${item.name}" sem membro atribuído`
    if (isPricePending(item)) return `Informe o valor final de "${item.name}" antes de cobrar`
  }
  return null
}

/** @remarks The owner performs any service; anyone else needs an operational professional profile (#361). */
export function canPerformServices(
  role: AccessKind,
  operationalStatus: OperationalStatus | undefined,
): boolean {
  if (role === 'owner') return true
  return operationalStatus !== undefined && isOperational(operationalStatus)
}

/** @remarks The one professional of a sale (#487): who performs its service when there is one, otherwise who sold its first item; `null` for a sale without items. Older sales may carry one per item; those stay as they were. */
export function orderSellerId(
  items: readonly { kind: OrderItemKind; attributedUserId: string }[],
): string | null {
  return (items.find((item) => item.kind === 'service') ?? items[0])?.attributedUserId ?? null
}

/** @remarks Keeps the preferred member when they are a candidate, else the first candidate (`''` when none). */
export function pickAttributedUserId(
  candidates: readonly { userId: string }[],
  preferred: string,
): string {
  if (candidates.some((c) => c.userId === preferred)) return preferred
  return candidates[0]?.userId ?? ''
}

/** @remarks The commission a line shows: what the close accrued once closed, otherwise the rule the close will apply (none while the line is below its product's minimum). */
export function lineCommission(
  item: Pick<
    OrderItem,
    | 'kind'
    | 'refId'
    | 'attributedUserId'
    | 'commission'
    | 'commissionMinTotalCents'
    | 'quantity'
    | 'unitPriceCents'
  > & {
    persistedId: string | null
  },
  memberCommissions: readonly MemberServiceCommission[],
  accrued: readonly Pick<Commission, 'orderItemId' | 'commissionKind' | 'commissionValue'>[],
): ItemCommission | null {
  const closed = accrued.find((c) => c.orderItemId === item.persistedId)
  if (closed) {
    return { rule: { kind: closed.commissionKind, value: closed.commissionValue }, source: 'item' }
  }
  if (!reachesCommissionMin(item, computeItemLineTotal(item))) return null
  return resolveItemCommission(item, memberCommissions)
}
