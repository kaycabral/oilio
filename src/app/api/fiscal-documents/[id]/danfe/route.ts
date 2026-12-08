import { getSessionUser } from '@/shared/auth/session'
import { sessionDb } from '@/shared/db/client'
import { getActiveOrgContext } from '@/shared/org/membership'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser()
  if (!session) return new Response('Unauthorized', { status: 401 })
  const ctx = await getActiveOrgContext(session.uid)
  if (!ctx) return new Response('Forbidden', { status: 403 })

  const { id } = await params
  const db = await sessionDb()
  const { data } = await db
    .from('fiscal_documents')
    .select('danfe_html')
    .eq('org_id', ctx.membership.orgId)
    .eq('id', id)
    .maybeSingle()
  if (!data?.danfe_html) return new Response('Not found', { status: 404 })

  return new Response(data.danfe_html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:",
    },
  })
}
