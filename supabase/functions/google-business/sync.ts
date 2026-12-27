import {
  exchangeCode,
  type Fetch,
  type GoogleCredentials,
  GoogleError,
  type GoogleLocation,
  listLocations,
  patchLocation,
  refreshAccessToken,
  syncBookingLink,
} from './google.ts'
import { type Agenda, bookingUri, buildLocationPatch, type Closure } from './profile.ts'

export type PendingSync = {
  readonly orgId: string
  readonly unitId: string
  readonly requestedAt: string
  readonly locationName: string
  readonly actionLinkName: string | null
  readonly websiteUri: string | null
  readonly description: string | null
  readonly timezone: string
  readonly agenda: Agenda
  readonly mobile: string | null
  readonly bookable: boolean
  readonly orgSlug: string
  readonly unitSlug: string
  readonly closures: readonly Closure[]
  readonly refreshToken: string | null
}

export type SyncOutcome = {
  readonly orgId: string
  readonly unitId: string
  readonly requestedAt: string
  readonly error: string | null
  readonly actionLinkName: string | null
}

export type SyncDeps = {
  readonly fetch: Fetch
  readonly credentials: GoogleCredentials
  readonly siteUrl: string
  readonly now: () => Date
  readonly take: () => Promise<readonly PendingSync[]>
  readonly done: (outcome: SyncOutcome) => Promise<void>
}

function describe(error: unknown): string {
  if (error instanceof GoogleError) return `${error.operation}:${error.status}`
  return 'internal_error'
}

/** @remarks Pushes one unit to its Google location; the error kept is an operation and status code, never a Google payload. */
export async function syncOne(deps: SyncDeps, pending: PendingSync): Promise<SyncOutcome> {
  const base = { orgId: pending.orgId, unitId: pending.unitId, requestedAt: pending.requestedAt }
  if (!pending.refreshToken) {
    return { ...base, error: 'missing_token', actionLinkName: pending.actionLinkName }
  }
  try {
    const accessToken = await refreshAccessToken(deps.fetch, deps.credentials, pending.refreshToken)
    await patchLocation(
      deps.fetch,
      accessToken,
      pending.locationName,
      buildLocationPatch(pending, deps.now()),
    )
    const actionLinkName = await syncBookingLink(
      deps.fetch,
      accessToken,
      pending.locationName,
      pending.actionLinkName,
      pending.bookable ? bookingUri(deps.siteUrl, pending.orgSlug, pending.unitSlug) : null,
    )
    return { ...base, error: null, actionLinkName }
  } catch (error) {
    return { ...base, error: describe(error), actionLinkName: pending.actionLinkName }
  }
}

export async function syncPending(deps: SyncDeps): Promise<{ synced: number; failed: number }> {
  let synced = 0
  let failed = 0
  for (const pending of await deps.take()) {
    const outcome = await syncOne(deps, pending)
    await deps.done(outcome)
    if (outcome.error) failed++
    else synced++
  }
  return { synced, failed }
}

export type CallbackDeps = {
  readonly fetch: Fetch
  readonly credentials: GoogleCredentials
  readonly redirectUri: string
  readonly complete: (
    state: string,
    refreshToken: string,
    locations: readonly GoogleLocation[],
  ) => Promise<void>
}

/** @remarks Google's OAuth redirect: trades the code for a refresh token, lists the locations and binds both to the unit the state was issued for. */
export async function handleCallback(
  deps: CallbackDeps,
  params: URLSearchParams,
): Promise<'connected' | 'denied' | 'failed'> {
  const state = params.get('state')
  const code = params.get('code')
  if (!state) return 'failed'
  if (params.get('error') || !code) return 'denied'
  try {
    const tokens = await exchangeCode(deps.fetch, deps.credentials, code, deps.redirectUri)
    const locations = await listLocations(deps.fetch, tokens.accessToken)
    await deps.complete(state, tokens.refreshToken, locations)
    return 'connected'
  } catch (error) {
    console.error('google_business_connect_failed', describe(error))
    return 'failed'
  }
}
