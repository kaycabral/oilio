import { describeError, type Fetch, type NfseEnvironment, NfseParametersClient } from '@cbrl/dfe'

/** What the settings page gets: the municipality's ISS rates for a cTribNac. */
export type IssRateLookup =
  | {
      readonly status: 'found'
      readonly agreement: boolean | null
      readonly rates: readonly {
        readonly municipalCode: string
        readonly description: string
        readonly rate: number
      }[]
    }
  | { readonly status: 'not_found'; readonly agreement: boolean | null }
  | { readonly status: 'unavailable' }

const DESCRIPTION_MAX = 160
const TIMEOUT_MS = 8_000

/**
 * Reads the ADN municipal parameters (read-only). Any failure degrades to
 * `unavailable`: the settings keep the manual ISS field.
 */
export async function lookupIssRate(input: {
  readonly fetch: Fetch
  readonly environment: NfseEnvironment
  readonly cityIbgeCode: string
  readonly nationalCode: string
  readonly date: string
  readonly log?: (...data: unknown[]) => void
}): Promise<IssRateLookup> {
  const parameters = new NfseParametersClient({
    environment: input.environment,
    fetch: input.fetch,
    timeoutMs: TIMEOUT_MS,
  })
  try {
    const agreement = await parameters.agreement(input.cityIbgeCode)
    if (!agreement) return { status: 'not_found', agreement: false }
    const services = await parameters.servicesOf(input.cityIbgeCode, input.nationalCode, input.date)
    if (services.length === 0) return { status: 'not_found', agreement: agreement.nationalIssuer }
    return {
      status: 'found',
      agreement: agreement.nationalIssuer,
      rates: services.map((service) => ({
        municipalCode: service.municipalCode,
        description: service.description.trim().slice(0, DESCRIPTION_MAX),
        rate: service.rate,
      })),
    }
  } catch (error) {
    ;(input.log ?? console.warn)('nfse iss lookup failed', describeError(error))
    return { status: 'unavailable' }
  }
}

/** `YYYY-MM-DD` of a moment in a timezone. */
export function localDate(at: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(at)
}
