import { SourceUnavailableError, type FetchText } from './types'

const USER_AGENT = 'Mozilla/5.0'

export interface FetchTextOptions {
  readonly fetchImpl?: typeof fetch
  readonly timeoutMs?: number
  readonly minIntervalMs?: number
  readonly now?: () => number
  readonly sleep?: (ms: number) => Promise<void>
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * @remarks Plain GET, polite to each host (at least `minIntervalMs` between two
 * requests to the same host): the body on 2xx, `null` when the source has no such
 * page, and {@link SourceUnavailableError} when it cannot answer now (rate limit,
 * server error, network), so the GTIN is retried instead of recorded as missing.
 */
export function createFetchText(options: FetchTextOptions = {}): FetchText {
  const {
    fetchImpl = fetch,
    timeoutMs = 8000,
    minIntervalMs = 1500,
    now = Date.now,
    sleep = defaultSleep,
  } = options
  const lastRequestAt = new Map<string, number>()
  return async (url) => {
    const host = new URL(url).host
    const last = lastRequestAt.get(host)
    if (last !== undefined) {
      const wait = last + minIntervalMs - now()
      if (wait > 0) await sleep(wait)
    }
    lastRequestAt.set(host, now())
    let response: Response
    try {
      response = await fetchImpl(url, {
        headers: { 'user-agent': USER_AGENT },
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch {
      throw new SourceUnavailableError(url)
    }
    if (response.status === 429 || response.status >= 500) throw new SourceUnavailableError(url)
    return response.ok ? await response.text() : null
  }
}
