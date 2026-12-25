import { isCatalogProduct } from '@/domain'
import { productFiscalMode, type ProductFiscalMode } from '@/features/catalog/core/product-fiscal'
import { listCatalogItems } from '@/shared/db/catalog-item-read'
import { sessionDb } from '@/shared/db/client'
import { chunkIds, must } from '@/shared/db/query'
import 'server-only'

/** @remarks True when any unit of the org the member can see issues NFC-e or NF-e. */
export async function orgInvoicesGoods(orgId: string): Promise<boolean> {
  const db = await sessionDb()
  const [nfce, nfe] = await Promise.all([
    db
      .from('unit_nfce_settings')
      .select('unit_id')
      .eq('org_id', orgId)
      .eq('enabled', true)
      .limit(1),
    db.from('unit_nfe_settings').select('unit_id').eq('org_id', orgId).eq('enabled', true).limit(1),
  ])
  return must(nfce).length > 0 || must(nfe).length > 0
}

/** @remarks The NCM the global product base knows for a barcode; issuing falls back to it. */
export async function knownNcmForGtin(gtin14: string | null): Promise<string | null> {
  if (gtin14 === null) return null
  const db = await sessionDb()
  const row = must(await db.from('products').select('ncm').eq('gtin14', gtin14).maybeSingle())
  return row?.ncm ?? null
}

/**
 * @remarks Active products of the unit that would block an invoice for lack of NCM: no NCM of
 * their own and none in the global product base for their barcode.
 */
export async function countProductsWithoutNcm(orgId: string, unitId: string): Promise<number> {
  const items = await listCatalogItems(orgId, { unitIds: [unitId] })
  const missing = items.filter((it) => !it.archivedAt && isCatalogProduct(it) && !it.ncm)
  const gtins = [
    ...new Set(missing.flatMap((it) => (isCatalogProduct(it) && it.gtin14 ? [it.gtin14] : []))),
  ]
  if (gtins.length === 0) return missing.length
  const db = await sessionDb()
  const pages = await Promise.all(
    chunkIds(gtins).map(async (ids) =>
      must(await db.from('products').select('gtin14').in('gtin14', ids).not('ncm', 'is', null)),
    ),
  )
  const known = pages.flat()
  const covered = new Set(known.map((row) => row.gtin14))
  return missing.filter((it) => !(isCatalogProduct(it) && it.gtin14 && covered.has(it.gtin14)))
    .length
}

/** @remarks True when any unit of the org derives the taxation at issue time (#568). */
export async function orgDerivesTaxation(orgId: string): Promise<boolean> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('unit_nfce_settings')
      .select('unit_id')
      .eq('org_id', orgId)
      .eq('derived_taxation', true)
      .limit(1),
  )
  return rows.length > 0
}

/** @remarks The barcodes among `gtins` whose NCM the product base already knows. */
export async function gtinsKnownInBase(gtins: readonly (string | null)[]): Promise<string[]> {
  return gtinsInProductBase(gtins, true)
}

export async function gtinsInBase(gtins: readonly (string | null)[]): Promise<string[]> {
  return gtinsInProductBase(gtins, false)
}

async function gtinsInProductBase(
  gtins: readonly (string | null)[],
  withNcm: boolean,
): Promise<string[]> {
  const wanted = [...new Set(gtins.filter((gtin): gtin is string => gtin !== null))]
  if (wanted.length === 0) return []
  const db = await sessionDb()
  const found = await Promise.all(
    chunkIds(wanted).map(async (chunk) => {
      const query = db.from('products').select('gtin14').in('gtin14', chunk)
      return must(await (withNcm ? query.not('ncm', 'is', null) : query)).map((row) => row.gtin14)
    }),
  )
  return found.flat()
}

export async function productFiscalModeFor(
  orgId: string,
  gtin14: string | null,
): Promise<ProductFiscalMode> {
  const [invoicesGoods, knownNcm, derivesTaxation] = await Promise.all([
    orgInvoicesGoods(orgId),
    knownNcmForGtin(gtin14),
    orgDerivesTaxation(orgId),
  ])
  return productFiscalMode({ invoicesGoods, knownInBase: knownNcm !== null, derivesTaxation })
}
