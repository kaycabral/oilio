import { isNumberUnavailableCode } from '@cbrl/dfe'
import type { Outcome } from './session.ts'

export const MAX_BURNED_NUMBERS = 3

/**
 * Runs an issue attempt and, while SEFAZ refuses its number for good (voided
 * there or taken by another invoice), burns that number and tries again: the
 * next reserve takes a fresh number. Bounded, so a bad series never loops;
 * the numbers skipped go back to the app to tell the user.
 */
export async function skippingBurnedNumbers(
  attempt: () => Promise<Outcome>,
  burn: (documentId: string) => Promise<unknown>,
): Promise<Outcome> {
  const skipped: number[] = []
  for (;;) {
    const outcome = await attempt()
    const { code, number, documentId } = outcome
    const burned = !outcome.ok && typeof code === 'number' && isNumberUnavailableCode(code)
    if (!burned || typeof documentId !== 'string' || typeof number !== 'number') {
      return withSkipped(outcome, skipped)
    }
    await burn(documentId)
    skipped.push(number)
    if (skipped.length >= MAX_BURNED_NUMBERS) {
      return withSkipped(outcome, skipped)
    }
  }
}

function withSkipped(outcome: Outcome, skipped: readonly number[]): Outcome {
  return skipped.length === 0 ? outcome : { ...outcome, skippedNumbers: skipped }
}
