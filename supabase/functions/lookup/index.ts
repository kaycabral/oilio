import { createClient } from '@supabase/supabase-js'
import { createLookup, parseLookupRequest } from './lookup.ts'

/**
 * CNPJ and CEP lookups for the signed-in user, called from the browser with
 * the user's JWT. Answers `{ ok, data | error }`; see lookup.ts.
 */

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
}

const lookup = createLookup({ fetch: (input, init) => fetch(input, init), now: Date.now })
const auth = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
  auth: { persistSession: false },
})

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405)

  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const userId = token ? await authenticatedUser(token) : null
  if (!userId) return json({ ok: false, error: 'unauthorized' }, 401)

  const body = parseLookupRequest(await request.json().catch(() => null))
  if (!body) return json({ ok: false, error: 'bad_request' }, 400)
  return json(await lookup(userId, body))
})

async function authenticatedUser(token: string): Promise<string | null> {
  const { data, error } = await auth.auth.getClaims(token)
  if (error || !data) return null
  const { sub, role } = data.claims
  return role === 'authenticated' && typeof sub === 'string' ? sub : null
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'content-type': 'application/json' },
  })
}
