import { createClient } from '@supabase/supabase-js'
import { createLeadQr } from './lead_qr.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

const leadQr = createLeadQr({
  whatsappNumber: Deno.env.get('LEAD_WHATSAPP_NUMBER'),
  fallbackUrl: Deno.env.get('LEAD_SITE_URL') ?? 'https://oilio.com.br',
  storeName: async (store) => {
    const { data } = await db.from('orgs').select('name').eq('slug', store).limit(1).maybeSingle()
    const name = typeof data?.name === 'string' ? data.name.trim() : ''
    return name || null
  },
  record: async (scan) => {
    const { error } = await db.from('lead_qr_scans').insert(scan)
    if (error) console.error('lead_qr_scan_failed', error.code)
  },
})

Deno.serve(async (request) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } })
  }
  const location = await leadQr(new URL(request.url), request.headers.get('user-agent'))
  return new Response(null, {
    status: 302,
    headers: { location, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' },
  })
})
