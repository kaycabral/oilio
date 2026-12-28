import { coverageOf, type OrderItem } from '../types/order'
import { withLineTotal } from './order'

type PricedLine = Pick<
  OrderItem,
  'startingPriceCents' | 'priceConfirmed' | 'unitPriceCents' | 'coverage'
>

/** @remarks A sold "a partir de" line still waiting for its final value; a line covered by a plan has nothing to charge, so it never waits. */
export function isPricePending(item: PricedLine): boolean {
  return (
    item.startingPriceCents !== undefined &&
    item.priceConfirmed !== true &&
    coverageOf(item) === 'sale'
  )
}

/** @remarks The final value of an "a partir de" line is never below its starting price; a lower charge goes through the sale discount. */
export function finalPriceProblem(
  startingPriceCents: number,
  finalPriceCents: number,
): string | null {
  if (!Number.isInteger(finalPriceCents) || finalPriceCents < 0) return 'Valor final inválido'
  return finalPriceCents < startingPriceCents
    ? 'O valor final não pode ser menor que o preço "a partir de"'
    : null
}

export function withFinalPrice(item: OrderItem, finalPriceCents: number): OrderItem | string {
  if (item.startingPriceCents === undefined) return 'O preço deste item não é editável'
  const problem = finalPriceProblem(item.startingPriceCents, finalPriceCents)
  if (problem !== null) return problem
  return withLineTotal({ ...item, unitPriceCents: finalPriceCents, priceConfirmed: true })
}
