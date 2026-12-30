import { loadPrintedSale } from '@/features/orders/adapters/load-printed-sale'
import { buildPrintedSaleHtml } from '@/features/orders/core/printed-sale'
import { getSessionUser } from '@/shared/auth/session'
import { getActiveOrgContext } from '@/shared/org/membership'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionUser()
  if (!session) return new Response('Unauthorized', { status: 401 })
  const ctx = await getActiveOrgContext(session.uid)
  if (!ctx) return new Response('Forbidden', { status: 403 })

  const sale = await loadPrintedSale(ctx.membership, (await params).id)
  if (!sale) return new Response('Not found', { status: 404 })

  return new Response(buildPrintedSaleHtml(sale), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src https:",
    },
  })
}
