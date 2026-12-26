import { createClient } from '@supabase/supabase-js'
import { syncNcm } from './ncm.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

Deno.serve(async (request) => {
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405)
  const outcome = await syncNcm({
    fetch: (input, init) => fetch(input, init),
    now: Date.now,
    lastSyncedAt: async () => {
      const { data, error } = await db
        .from('fiscal_reference_datasets')
        .select('last_synced_at, last_sync_status')
        .eq('key', 'ncm')
        .single()
      if (error) throw new Error(error.message)
      return data.last_synced_at && data.last_sync_status !== 'failed'
        ? new Date(data.last_synced_at)
        : null
    },
    apply: async (version, hash, codes) => {
      const { data, error } = await db.rpc('sync_fiscal_ncm', {
        p_source_version: version,
        p_source_hash: hash,
        p_codes: codes,
      })
      if (error) throw new Error(error.message)
      return data
    },
    recordFailure: async (detail) => {
      await db.rpc('record_fiscal_sync_failure', { p_dataset_key: 'ncm', p_error: detail })
    },
  })
  if (outcome.ok) return json(outcome)
  return json(outcome, outcome.error === 'too_soon' ? 429 : 502)
})

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}
