import { createClient } from '@supabase/supabase-js'
import { createLeadQr } from './lead_qr.ts'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

const leadQr = createLeadQr({
  whatsappNumber: Deno.env.get('LEAD_WHATSAPP_NUMBER'),
  fallbackUrl: Deno.env.get('LEAD_SITE_URL') ?? 'https://oilio.com.br',
  record: async (scan) => {
    const { data, error } = await db.rpc('record_lead_qr_scan', {
      p_store: scan.store,
      p_document_id: scan.documentId,
      p_source: scan.source,
      p_medium: scan.medium,
      p_campaign: scan.campaign,
      p_device: scan.device,
    })
    if (error) {
      console.error('lead_qr_scan_failed', error.code)
      return null
    }
    return typeof data === 'string' && data ? data : null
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
