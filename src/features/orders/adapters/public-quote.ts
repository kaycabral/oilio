import 'server-only'

import { PublicQuote } from '@/features/orders/core/quote'
import { anonDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{22,}$/

/** @remarks The quote behind a shared link, read as anon through `public_order_quote` (store, number, lines and totals only). Null for an unknown, malformed or cancelled one. */
export async function loadPublicQuote(token: string): Promise<PublicQuote | null> {
  if (!TOKEN_SHAPE.test(token)) return null
  const db = await anonDb()
  const data: unknown = must(await db.rpc('public_order_quote', { p_token: token }))
  if (data === null) return null
  const parsed = PublicQuote.safeParse(data)
  return parsed.success ? parsed.data : null
}
