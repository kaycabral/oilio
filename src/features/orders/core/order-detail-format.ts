import {
  DEFAULT_MEASURE_UNIT,
  MAX_ITEM_QUANTITY,
  allowsFraction,
  measureUnitOf,
  parseQuantityInput,
  roundQuantity,
  type CatalogProductItem,
  type CatalogServiceItem,
  type MeasureUnit,
  type Order,
  type OrderItemKind,
  type PaymentMethod,
} from '@/domain'

export type CatalogOption = {
  id: string
  name: string
  priceCents: number
  startingPrice: boolean
  kind: OrderItemKind
  code: string | null
  barcode: string | null
  measureUnit: MeasureUnit
}

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  cash: 'Dinheiro',
  credit_card: 'Cartão de crédito',
  debit_card: 'Cartão de débito',
  pix: 'PIX',
}

export function attributionLabel(kind: OrderItemKind): string {
  return kind === 'service' ? 'Executor' : 'Vendedor'
}

/** @remarks With no item picked, the field keeps the label of the last kind added, or of the only kind the catalog sells, so it does not flip after the first item. */
export function attributionFieldLabel(
  kind: OrderItemKind | null,
  catalogKinds: readonly OrderItemKind[],
): string {
  if (kind) return attributionLabel(kind)
  const kinds = new Set(catalogKinds)
  const [only] = kinds
  return kinds.size === 1 && only ? attributionLabel(only) : 'Profissional'
}

export function statusLine(
  order: Pick<Order, 'status' | 'createdAt' | 'updatedAt' | 'closedAt' | 'paymentMethod'>,
): string {
  if (order.status === 'open') {
    return `Aberta em ${new Date(order.createdAt).toLocaleString('pt-BR')}`
  }
  if (order.status === 'cancelled') {
    return `Cancelada em ${new Date(order.updatedAt).toLocaleString('pt-BR')}`
  }
  const closedAt = order.closedAt ? new Date(order.closedAt).toLocaleString('pt-BR') : '—'
  const method = order.paymentMethod ? PAYMENT_LABEL[order.paymentMethod] : '—'
  return `Fechada em ${closedAt} · ${method}`
}

export function buildCatalogOptions(
  services: Pick<CatalogServiceItem, 'id' | 'name' | 'priceCents' | 'priceVisibility'>[],
  products: Pick<
    CatalogProductItem,
    'id' | 'name' | 'priceCents' | 'sku' | 'gtin14' | 'measureUnit'
  >[],
): CatalogOption[] {
  return [
    ...services.map((s) => ({
      id: s.id,
      name: s.name,
      priceCents: s.priceCents,
      startingPrice: s.priceVisibility === 'starting_at',
      kind: 'service' as const,
      code: null,
      barcode: null,
      measureUnit: DEFAULT_MEASURE_UNIT,
    })),
    ...products.map((p) => ({
      id: p.id,
      name: p.name,
      priceCents: p.priceCents,
      startingPrice: false,
      kind: 'product' as const,
      code: p.sku,
      barcode: p.gtin14,
      measureUnit: measureUnitOf(p),
    })),
  ].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
}

export function minItemQuantity(unit: MeasureUnit): number {
  return allowsFraction(unit) ? 0.001 : 1
}

export function clampQuantity(quantity: number, isService: boolean, unit: MeasureUnit): number {
  if (isService || !Number.isFinite(quantity)) return 1
  const stepped = allowsFraction(unit) ? roundQuantity(quantity) : Math.round(quantity)
  return Math.min(MAX_ITEM_QUANTITY, Math.max(minItemQuantity(unit), stepped))
}

/**
 * @remarks A quantity typed on an item line: comma decimals for units sold in
 * fractions, whole numbers otherwise. Zero means remove the line; null means
 * unreadable, so the line keeps what it had.
 */
export function typedQuantity(raw: string, unit: MeasureUnit): number | null {
  const parsed = parseQuantityInput(raw)
  if (parsed === null || parsed < 0) return null
  if (roundQuantity(parsed) === 0) return 0
  return clampQuantity(parsed, false, unit)
}
