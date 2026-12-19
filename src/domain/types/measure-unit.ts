import { z } from 'zod'

export const MEASURE_UNITS = [
  'un',
  'kg',
  'g',
  'l',
  'ml',
  'm',
  'm2',
  'm3',
  'cx',
  'pct',
  'sc',
  'mil',
] as const
export const MeasureUnit = z.literal(MEASURE_UNITS)
export type MeasureUnit = z.infer<typeof MeasureUnit>

export const DEFAULT_MEASURE_UNIT: MeasureUnit = 'un'

export const MAX_ITEM_QUANTITY = 99_999

export const QUANTITY_FRACTION_DIGITS = 3

const FRACTIONAL_UNITS: ReadonlySet<MeasureUnit> = new Set(['kg', 'l', 'm', 'm2', 'm3', 'mil'])

export const MEASURE_UNIT_SYMBOL: Record<MeasureUnit, string> = {
  un: 'un',
  kg: 'kg',
  g: 'g',
  l: 'L',
  ml: 'mL',
  m: 'm',
  m2: 'm²',
  m3: 'm³',
  cx: 'cx',
  pct: 'pct',
  sc: 'sc',
  mil: 'milheiro',
}

export const MEASURE_UNIT_NAME: Record<MeasureUnit, string> = {
  un: 'Unidade (un)',
  kg: 'Quilo (kg)',
  g: 'Grama (g)',
  l: 'Litro (L)',
  ml: 'Mililitro (mL)',
  m: 'Metro (m)',
  m2: 'Metro quadrado (m²)',
  m3: 'Metro cúbico (m³)',
  cx: 'Caixa (cx)',
  pct: 'Pacote (pct)',
  sc: 'Saco (sc)',
  mil: 'Milheiro',
}

export function measureUnitOf(item: { measureUnit?: MeasureUnit }): MeasureUnit {
  return item.measureUnit ?? DEFAULT_MEASURE_UNIT
}

export function allowsFraction(unit: MeasureUnit): boolean {
  return FRACTIONAL_UNITS.has(unit)
}

export function roundQuantity(quantity: number): number {
  const factor = 10 ** QUANTITY_FRACTION_DIGITS
  return Math.round(quantity * factor) / factor
}

/** @remarks Services always carry quantity 1; products take up to three decimals when their unit is fractional and whole numbers otherwise. Returns null when the quantity is not acceptable. */
export function normalizeItemQuantity(
  quantity: number,
  unit: MeasureUnit,
  isService: boolean,
): number | null {
  if (isService) return quantity === 1 ? 1 : null
  if (!Number.isFinite(quantity)) return null
  const rounded = roundQuantity(quantity)
  if (rounded <= 0 || rounded > MAX_ITEM_QUANTITY) return null
  if (!allowsFraction(unit) && !Number.isInteger(rounded)) return null
  return rounded
}

export function formatQuantity(quantity: number): string {
  return quantity.toLocaleString('pt-BR', {
    maximumFractionDigits: QUANTITY_FRACTION_DIGITS,
    useGrouping: false,
  })
}

export function formatQuantityWithUnit(quantity: number, unit: MeasureUnit): string {
  const amount = formatQuantity(quantity)
  return unit === DEFAULT_MEASURE_UNIT ? amount : `${amount} ${MEASURE_UNIT_SYMBOL[unit]}`
}

/** @remarks Accepts a comma as the decimal separator (dots are then thousands separators) or a plain dot decimal when there is no comma. */
export function parseQuantityInput(raw: string): number | null {
  const trimmed = raw.trim()
  const normalized = trimmed.includes(',') ? trimmed.replace(/\./g, '').replace(',', '.') : trimmed
  if (normalized === '') return null
  const value = Number(normalized)
  return Number.isFinite(value) ? value : null
}
