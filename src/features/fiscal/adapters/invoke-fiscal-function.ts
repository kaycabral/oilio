import {
  FISCAL_FUNCTION_TIMEOUT_MS,
  type FiscalFunctionOutcome,
  isFiscalFunctionOutcome,
  transportFailure,
} from '@/features/fiscal/core/fiscal-function'
import { sessionDb } from '@/shared/db/client'

export async function invokeFiscalFunction(
  name: 'nfce' | 'nfse',
  body: Record<string, unknown>,
): Promise<FiscalFunctionOutcome> {
  const db = await sessionDb()
  const result = await db.functions.invoke<unknown>(name, {
    body,
    timeout: FISCAL_FUNCTION_TIMEOUT_MS,
  })
  if (isFiscalFunctionOutcome(result.data)) return result.data
  const context: unknown = result.error === null ? null : Reflect.get(result.error, 'context')
  if (context instanceof Response) {
    const answer: unknown = await context.json().catch(() => null)
    if (isFiscalFunctionOutcome(answer)) return answer
    return { ok: false, error: 'service_unavailable' }
  }
  return transportFailure(context)
}
