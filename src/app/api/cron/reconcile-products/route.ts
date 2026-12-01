import { reconcilePendingProducts } from '@/features/catalog/adapters/reconcile-products'
import { isAuthorizedCron } from '@/shared/cron-auth'
import { serviceDb } from '@/shared/db/service'
import { withRequestContext } from '@cbrl/log'
import { NextResponse } from 'next/server'

async function postHandler(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const url = new URL(request.url)
  const nowParam = url.searchParams.get('now')
  const parsedNow = nowParam ? new Date(nowParam) : new Date()
  const now = Number.isNaN(parsedNow.getTime()) ? new Date() : parsedNow

  const reconciled = await reconcilePendingProducts(serviceDb(), now).catch(() => 0)

  return NextResponse.json({ ok: true, reconciled })
}

export const GET = withRequestContext(postHandler)
export const POST = withRequestContext(postHandler)
