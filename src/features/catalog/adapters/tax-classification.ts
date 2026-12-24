import 'server-only'

import type { TaxClassification } from '@/features/catalog/core/tax-classification'
import { sessionDb } from '@/shared/db/client'

/** @remarks Live products of the org, other than `exceptId`, still classified as `from`. */
export async function countClassificationPeers(
  orgId: string,
  from: TaxClassification,
  exceptId: string,
): Promise<number> {
  if (from.ncm === null) return 0
  const db = await sessionDb()
  let query = db
    .from('catalog_items')
    .select('id', { count: 'exact', head: true })
    .eq('org_id', orgId)
    .eq('kind', 'product')
    .is('archived_at', null)
    .neq('id', exceptId)
    .eq('ncm', from.ncm)
  query =
    from.cfop === null ? query.is('fiscal->>cfop', null) : query.eq('fiscal->>cfop', from.cfop)
  query =
    from.icmsCode === null
      ? query.is('fiscal->icms->>code', null)
      : query.eq('fiscal->icms->>code', from.icmsCode)
  query = from.cest === null ? query.is('cest', null) : query.eq('cest', from.cest)
  const { count, error } = await query
  if (error) throw error
  return count ?? 0
}
