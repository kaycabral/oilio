import 'server-only'

import type { FiscalDocument } from '@/domain'
import type { ClosedOrder } from '@/domain/types/order'
import { sessionDb } from '@/shared/db/client'
import { FISCAL_DOCUMENT_COLUMNS, fiscalDocumentFromRow } from '@/shared/db/mappers/fiscal'
import { orderFromRow } from '@/shared/db/mappers/order'
import { must } from '@/shared/db/query'

export const RECENT_SALES_LIMIT = 15

export type PosRecentSale = {
  readonly order: ClosedOrder
  readonly documents: FiscalDocument[]
}

export async function loadRecentSales(orgId: string, unitId: string): Promise<PosRecentSale[]> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('orders')
      .select('*')
      .eq('org_id', orgId)
      .eq('unit_id', unitId)
      .eq('status', 'closed')
      .order('closed_at', { ascending: false })
      .limit(RECENT_SALES_LIMIT),
  )
  if (rows.length === 0) return []
  const documents = must(
    await db
      .from('fiscal_documents')
      .select(FISCAL_DOCUMENT_COLUMNS)
      .eq('org_id', orgId)
      .in(
        'order_id',
        rows.map((row) => row.id),
      )
      .order('created_at', { ascending: false }),
  ).map(fiscalDocumentFromRow)
  return rows.flatMap((row) => {
    const order = orderFromRow(row)
    if (order.status !== 'closed') return []
    return [{ order, documents: documents.filter((doc) => doc.orderId === row.id) }]
  })
}
