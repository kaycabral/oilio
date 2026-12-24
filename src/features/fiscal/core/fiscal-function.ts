export type FiscalFunctionOutcome = {
  ok: boolean
  error?: string
  message?: string | null
  protocol?: string
  contingency?: boolean
  skippedNumbers?: number[]
  registry?: string
  lookup?: unknown
  documents?: number
  nextAllowedAt?: string
  results?: unknown
}

export const FISCAL_FUNCTION_TIMEOUT_MS = 25_000

export const FISCAL_FUNCTION_TIMEOUT_MESSAGE =
  'O emissor de notas demorou para responder. Confira em instantes antes de tentar de novo.'

export function isFiscalFunctionOutcome(value: unknown): value is FiscalFunctionOutcome {
  return typeof value === 'object' && value !== null && 'ok' in value
}

function isAbort(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false
  const name: unknown = Reflect.get(value, 'name')
  return name === 'AbortError' || name === 'TimeoutError'
}

export function transportFailure(context: unknown): FiscalFunctionOutcome {
  return { ok: false, error: isAbort(context) ? 'timeout' : 'service_unavailable' }
}
