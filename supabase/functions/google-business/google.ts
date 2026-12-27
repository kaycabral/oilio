import type { LocationPatch } from './profile.ts'

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>

export type GoogleCredentials = { readonly clientId: string; readonly clientSecret: string }

export type GoogleLocation = { readonly name: string; readonly title: string }

export const TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const ACCOUNTS_URL = 'https://mybusinessaccountmanagement.googleapis.com/v1/accounts'
export const BUSINESS_INFO_URL = 'https://mybusinessbusinessinformation.googleapis.com/v1'
export const PLACE_ACTIONS_URL = 'https://mybusinessplaceactions.googleapis.com/v1'
export const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
export const BUSINESS_SCOPE = 'https://www.googleapis.com/auth/business.manage'

/** @remarks Offline access with forced consent, so Google always hands over a refresh token. */
export function authorizeUrl(clientId: string, redirectUri: string, state: string): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: BUSINESS_SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    state,
  })
  return `${AUTHORIZE_URL}?${params.toString()}`
}

export class GoogleError extends Error {
  constructor(
    readonly status: number,
    readonly operation: string,
  ) {
    super(`google ${operation} failed with ${status}`)
  }
}

async function call(fetcher: Fetch, operation: string, url: string, init: RequestInit) {
  const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(20_000) })
  if (!response.ok) {
    await response.body?.cancel()
    throw new GoogleError(response.status, operation)
  }
  const text = await response.text()
  return text ? (JSON.parse(text) as Record<string, unknown>) : {}
}

function bearer(accessToken: string, json = false): HeadersInit {
  return json
    ? { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' }
    : { authorization: `Bearer ${accessToken}` }
}

export async function exchangeCode(
  fetcher: Fetch,
  credentials: GoogleCredentials,
  code: string,
  redirectUri: string,
): Promise<{ accessToken: string; refreshToken: string }> {
  const body = await call(fetcher, 'token_exchange', TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  })
  const accessToken = body['access_token']
  const refreshToken = body['refresh_token']
  if (typeof accessToken !== 'string' || typeof refreshToken !== 'string') {
    throw new GoogleError(502, 'token_exchange')
  }
  return { accessToken, refreshToken }
}

export async function refreshAccessToken(
  fetcher: Fetch,
  credentials: GoogleCredentials,
  refreshToken: string,
): Promise<string> {
  const body = await call(fetcher, 'token_refresh', TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: credentials.clientId,
      client_secret: credentials.clientSecret,
      grant_type: 'refresh_token',
    }),
  })
  const accessToken = body['access_token']
  if (typeof accessToken !== 'string') throw new GoogleError(502, 'token_refresh')
  return accessToken
}

function list(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((v): v is Record<string, unknown> => typeof v === 'object' && v !== null)
    : []
}

/** @remarks Every location of every account the Google user manages (first 100 per account), for the manager to pick one. */
export async function listLocations(
  fetcher: Fetch,
  accessToken: string,
): Promise<GoogleLocation[]> {
  const accounts = await call(fetcher, 'list_accounts', `${ACCOUNTS_URL}?pageSize=20`, {
    headers: bearer(accessToken),
  })
  const locations: GoogleLocation[] = []
  for (const account of list(accounts['accounts'])) {
    const accountName = account['name']
    if (typeof accountName !== 'string' || !/^accounts\/[0-9]+$/.test(accountName)) continue
    const page = await call(
      fetcher,
      'list_locations',
      `${BUSINESS_INFO_URL}/${accountName}/locations?readMask=name,title&pageSize=100`,
      { headers: bearer(accessToken) },
    )
    for (const location of list(page['locations'])) {
      const name = location['name']
      const title = location['title']
      if (typeof name === 'string' && /^locations\/[0-9]+$/.test(name)) {
        locations.push({ name, title: typeof title === 'string' ? title.slice(0, 200) : name })
      }
    }
  }
  return locations
}

export async function patchLocation(
  fetcher: Fetch,
  accessToken: string,
  locationName: string,
  patch: LocationPatch,
): Promise<void> {
  const mask = encodeURIComponent(patch.updateMask)
  await call(fetcher, 'patch_location', `${BUSINESS_INFO_URL}/${locationName}?updateMask=${mask}`, {
    method: 'PATCH',
    headers: bearer(accessToken, true),
    body: JSON.stringify(patch.body),
  })
}

/**
 * @remarks Keeps the "Agendar" (APPOINTMENT) place action link on the booking
 * page: creates it, moves it when the page changes, removes it when the unit
 * is no longer bookable. Returns the link's resource name, or null.
 */
export async function syncBookingLink(
  fetcher: Fetch,
  accessToken: string,
  locationName: string,
  existing: string | null,
  uri: string | null,
): Promise<string | null> {
  if (existing && !existing.startsWith(`${locationName}/placeActionLinks/`)) existing = null
  if (uri === null) {
    if (existing) {
      try {
        await call(fetcher, 'delete_action_link', `${PLACE_ACTIONS_URL}/${existing}`, {
          method: 'DELETE',
          headers: bearer(accessToken),
        })
      } catch (error) {
        if (!(error instanceof GoogleError && error.status === 404)) throw error
      }
    }
    return null
  }
  if (existing) {
    try {
      await call(fetcher, 'update_action_link', `${PLACE_ACTIONS_URL}/${existing}?updateMask=uri`, {
        method: 'PATCH',
        headers: bearer(accessToken, true),
        body: JSON.stringify({ uri, placeActionType: 'APPOINTMENT' }),
      })
      return existing
    } catch (error) {
      if (!(error instanceof GoogleError && error.status === 404)) throw error
    }
  }
  const created = await call(
    fetcher,
    'create_action_link',
    `${PLACE_ACTIONS_URL}/${locationName}/placeActionLinks`,
    {
      method: 'POST',
      headers: bearer(accessToken, true),
      body: JSON.stringify({ uri, placeActionType: 'APPOINTMENT', isPreferred: true }),
    },
  )
  const name = created['name']
  return typeof name === 'string' ? name : null
}
