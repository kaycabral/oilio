import { assertEquals } from '@std/assert'
import type { Fetch } from './google.ts'
import { handleCallback, type PendingSync, type SyncOutcome, syncPending } from './sync.ts'

type Call = { url: string; method: string; body: string }

function fakeGoogle(routes: Record<string, (call: Call) => Response>): {
  fetch: Fetch
  calls: Call[]
} {
  const calls: Call[] = []
  const fetch: Fetch = (input, init) => {
    const call = { url: input, method: init?.method ?? 'GET', body: String(init?.body ?? '') }
    calls.push(call)
    const key = Object.keys(routes).find((k) => `${call.method} ${call.url}`.startsWith(k))
    return Promise.resolve(key ? routes[key](call) : new Response('{}', { status: 404 }))
  }
  return { fetch, calls }
}

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 })

const PENDING: PendingSync = {
  orgId: 'org',
  unitId: 'unit',
  requestedAt: '2027-02-01T12:00:00Z',
  locationName: 'locations/111',
  actionLinkName: null,
  websiteUri: null,
  description: 'Barbearia',
  timezone: 'America/Sao_Paulo',
  agenda: { mode: 'always_open' },
  mobile: '5511999990000',
  bookable: true,
  orgSlug: 'ze',
  unitSlug: 'centro',
  closures: [],
  refreshToken: 'refresh',
}

const BASE = {
  credentials: { clientId: 'id', clientSecret: 'secret' },
  siteUrl: 'https://www.oilio.com.br',
  now: () => new Date('2027-02-01T12:00:00Z'),
}

Deno.test('a pending unit is pushed and its booking link created', async () => {
  const google = fakeGoogle({
    'POST https://oauth2.googleapis.com/token': () => ok({ access_token: 'access' }),
    'PATCH https://mybusinessbusinessinformation.googleapis.com/v1/locations/111': () => ok({}),
    'POST https://mybusinessplaceactions.googleapis.com/v1/locations/111/placeActionLinks': () =>
      ok({ name: 'locations/111/placeActionLinks/9' }),
  })
  const outcomes: SyncOutcome[] = []
  const result = await syncPending({
    ...BASE,
    fetch: google.fetch,
    take: () => Promise.resolve([PENDING]),
    done: (outcome) => Promise.resolve(void outcomes.push(outcome)),
  })
  assertEquals(result, { synced: 1, failed: 0 })
  assertEquals(outcomes[0].actionLinkName, 'locations/111/placeActionLinks/9')
  assertEquals(outcomes[0].error, null)
  const create = google.calls.find((c) => c.url.endsWith('/placeActionLinks'))
  assertEquals(JSON.parse(create?.body ?? '{}').uri, 'https://www.oilio.com.br/ze/centro')
})

Deno.test('a unit no longer bookable loses its booking link', async () => {
  const google = fakeGoogle({
    'POST https://oauth2.googleapis.com/token': () => ok({ access_token: 'access' }),
    'PATCH https://mybusinessbusinessinformation.googleapis.com/v1/locations/111': () => ok({}),
    'DELETE https://mybusinessplaceactions.googleapis.com/v1/locations/111/placeActionLinks/9':
      () => ok({}),
  })
  const outcomes: SyncOutcome[] = []
  await syncPending({
    ...BASE,
    fetch: google.fetch,
    take: () =>
      Promise.resolve([
        { ...PENDING, bookable: false, actionLinkName: 'locations/111/placeActionLinks/9' },
      ]),
    done: (outcome) => Promise.resolve(void outcomes.push(outcome)),
  })
  assertEquals(outcomes[0], {
    orgId: 'org',
    unitId: 'unit',
    requestedAt: PENDING.requestedAt,
    error: null,
    actionLinkName: null,
  })
})

Deno.test(
  'a Google refusal is recorded as operation and status, and the link is kept',
  async () => {
    const google = fakeGoogle({
      'POST https://oauth2.googleapis.com/token': () => ok({ access_token: 'access' }),
      'PATCH https://mybusinessbusinessinformation.googleapis.com/v1/locations/111': () =>
        new Response('{"error":{"message":"secret detail"}}', { status: 403 }),
    })
    const outcomes: SyncOutcome[] = []
    const result = await syncPending({
      ...BASE,
      fetch: google.fetch,
      take: () =>
        Promise.resolve([{ ...PENDING, actionLinkName: 'locations/111/placeActionLinks/9' }]),
      done: (outcome) => Promise.resolve(void outcomes.push(outcome)),
    })
    assertEquals(result, { synced: 0, failed: 1 })
    assertEquals(outcomes[0].error, 'patch_location:403')
    assertEquals(outcomes[0].actionLinkName, 'locations/111/placeActionLinks/9')
  },
)

Deno.test('a connection without a token is not sent to Google', async () => {
  const google = fakeGoogle({})
  const outcomes: SyncOutcome[] = []
  await syncPending({
    ...BASE,
    fetch: google.fetch,
    take: () => Promise.resolve([{ ...PENDING, refreshToken: null }]),
    done: (outcome) => Promise.resolve(void outcomes.push(outcome)),
  })
  assertEquals(outcomes[0].error, 'missing_token')
  assertEquals(google.calls.length, 0)
})

Deno.test('the callback binds the refresh token and the locations to the state', async () => {
  const google = fakeGoogle({
    'POST https://oauth2.googleapis.com/token': () =>
      ok({ access_token: 'access', refresh_token: 'refresh' }),
    'GET https://mybusinessaccountmanagement.googleapis.com/v1/accounts': () =>
      ok({ accounts: [{ name: 'accounts/1' }, { name: 'bogus' }] }),
    'GET https://mybusinessbusinessinformation.googleapis.com/v1/accounts/1/locations': () =>
      ok({ locations: [{ name: 'locations/111', title: 'Centro' }, { name: 'x' }] }),
  })
  const completed: unknown[] = []
  const outcome = await handleCallback(
    {
      fetch: google.fetch,
      credentials: BASE.credentials,
      redirectUri: 'https://x/functions/v1/google-business/callback',
      complete: (state, refreshToken, locations) =>
        Promise.resolve(void completed.push({ state, refreshToken, locations })),
    },
    new URLSearchParams({ state: 's', code: 'c' }),
  )
  assertEquals(outcome, 'connected')
  assertEquals(completed, [
    {
      state: 's',
      refreshToken: 'refresh',
      locations: [{ name: 'locations/111', title: 'Centro' }],
    },
  ])
})

Deno.test('a denied consent or a failed exchange binds nothing', async () => {
  const deps = {
    fetch: fakeGoogle({}).fetch,
    credentials: BASE.credentials,
    redirectUri: 'r',
    complete: () => Promise.reject(new Error('must not be called')),
  }
  assertEquals(
    await handleCallback(deps, new URLSearchParams({ state: 's', error: 'access_denied' })),
    'denied',
  )
  assertEquals(await handleCallback(deps, new URLSearchParams({ code: 'c' })), 'failed')
  assertEquals(await handleCallback(deps, new URLSearchParams({ state: 's', code: 'c' })), 'failed')
})
