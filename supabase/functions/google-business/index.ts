import { createClient } from '@supabase/supabase-js'
import { authorizeUrl } from './google.ts'
import { type PendingSync, handleCallback, syncPending } from './sync.ts'

const service = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } },
)

const clientId = Deno.env.get('GOOGLE_BUSINESS_CLIENT_ID') ?? ''
const clientSecret = Deno.env.get('GOOGLE_BUSINESS_CLIENT_SECRET') ?? ''
const siteUrl = Deno.env.get('OILIO_SITE_URL') ?? 'https://www.oilio.com.br'
const redirectUri =
  Deno.env.get('GOOGLE_BUSINESS_REDIRECT_URI') ??
  `${Deno.env.get('SUPABASE_URL')}/functions/v1/google-business/callback`
const configured = clientId !== '' && clientSecret !== ''
const credentials = { clientId, clientSecret }

const SETTINGS_PATH = '/orders#settings/organizations'
const BATCH = 10

/**
 * Google Business Profile (#267). GET /status tells the app whether the Google
 * app is configured (the unit section stays hidden otherwise); GET /start sends
 * the browser to Google's consent screen with the one-use state the database
 * issued; GET /callback is Google's OAuth redirect (the state binds it to a
 * unit); POST with the dispatch token drains the
 * pending syncs queued by the database. Without the Google app credentials it
 * does nothing, so the feature stays inert until the API access is approved.
 */
Deno.serve(async (request) => {
  const url = new URL(request.url)
  if (request.method === 'GET' && url.pathname.endsWith('/status')) {
    return json({ configured })
  }
  if (request.method === 'GET' && url.pathname.endsWith('/start')) {
    const state = url.searchParams.get('state') ?? ''
    if (!configured || state === '') return back('unavailable')
    return Response.redirect(authorizeUrl(clientId, redirectUri, state), 302)
  }
  if (request.method === 'GET' && url.pathname.endsWith('/callback')) {
    if (!configured) return back('unavailable')
    const outcome = await handleCallback(
      {
        fetch: (input, init) => fetch(input, init),
        credentials,
        redirectUri,
        complete: async (state, refreshToken, locations) => {
          const { error } = await service.rpc('google_business_complete_connect', {
            p_state: state,
            p_refresh_token: refreshToken,
            p_locations: locations,
          })
          if (error) throw new Error(error.code ?? 'rpc_failed')
        },
      },
      url.searchParams,
    )
    return back(outcome)
  }
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405)
  const token = request.headers.get('x-oilio-dispatch-token') ?? ''
  const { data: expected } = await service.rpc('import_job_dispatch_token')
  if (typeof expected !== 'string' || !sameToken(token, expected)) {
    return json({ ok: false, error: 'unauthorized' }, 401)
  }
  if (!configured) return json({ ok: false, error: 'not_configured' }, 503)
  const result = await syncPending({
    fetch: (input, init) => fetch(input, init),
    credentials,
    siteUrl,
    now: () => new Date(),
    take: async () => {
      const { data, error } = await service.rpc('google_business_sync_take', { p_limit: BATCH })
      if (error) throw new Error(error.code ?? 'rpc_failed')
      return (Array.isArray(data) ? data : []) as PendingSync[]
    },
    done: async (outcome) => {
      const { error } = await service.rpc('google_business_sync_done', {
        p_org_id: outcome.orgId,
        p_unit_id: outcome.unitId,
        p_requested_at: outcome.requestedAt,
        p_error: outcome.error,
        p_action_link_name: outcome.actionLinkName,
      })
      if (error) console.error('google_business_sync_done_failed', error.code)
    },
  })
  return json({ ok: true, ...result })
})

function back(outcome: string): Response {
  const target = new URL(siteUrl)
  const [path, hash] = SETTINGS_PATH.split('#')
  target.pathname = path
  target.searchParams.set('google', outcome)
  target.hash = hash
  return Response.redirect(target.toString(), 302)
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function sameToken(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a)
  const right = new TextEncoder().encode(b)
  if (left.length !== right.length) return false
  return left.reduce((diff, byte, index) => diff | (byte ^ right[index]), 0) === 0
}
