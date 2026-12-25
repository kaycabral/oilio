'use server'

import { withStockAt } from '@/domain'
import { insertCatalogItem, toCatalogItem } from '@/features/catalog/adapters/catalog-item-write'
import { knownNcmForGtin, orgInvoicesGoods } from '@/features/catalog/adapters/product-invoicing'
import { parseScanInput, placeholderName, type ScanResult } from '@/features/catalog/core/scan'
import { assertFreeQuota } from '@/shared/billing/free-quota'
import { sessionDb } from '@/shared/db/client'
import type { TablesUpdate } from '@/shared/db/database.types'
import { newId } from '@/shared/db/new-id'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formString } from '@/shared/form-data'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { requireCan } from '@/shared/org/membership'
import { knownProduct, requestProductEnrichment } from '@/shared/product/product-enrichment'
import { logger } from '@cbrl/log'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'

/**
 * @remarks One scan of the "Escanear produtos" mode: an item the org already has
 * gets the quantity added to its stock (and the price, when typed); a new code
 * becomes a product named from the shared base, or a placeholder while the base
 * looks it up. Without a price, or without an NCM in an org that invoices goods,
 * the item stays inactive, out of sale.
 */
export async function scanProductAction(
  _previous: ScanResult | null,
  formData: FormData,
): Promise<ScanResult> {
  const code = formString(formData, 'code').trim()
  const fail = (error: string): ScanResult => ({ ok: false, code, error })
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return fail(r.error)
  const orgId = r.ctx.membership.orgId
  const input = parseScanInput({
    code,
    quantity: formString(formData, 'quantity'),
    price: formString(formData, 'price'),
  })
  if (typeof input === 'string') return fail(input)
  const { gtin14, quantity, priceCents } = input

  try {
    const db = await sessionDb()
    const { activeUnitId } = await resolveActiveUnit(r.ctx.membership)
    if (activeUnitId === null) {
      return fail('Cadastre ao menos uma unidade antes de escanear produtos.')
    }
    const needsNcm = await ncmMissingFor(orgId, gtin14)
    const counted = await countIn(db, {
      orgId,
      needsNcm,
      unitId: activeUnitId,
      gtin14,
      quantity,
      priceCents,
    })
    if (counted === 'busy') return fail(STOCK_BUSY)

    if (counted !== 'missing') {
      const existing = counted
      const stock = counted.stock
      revalidatePath('/catalog')
      return {
        ok: true,
        outcome: 'counted',
        gtin14,
        code,
        name: existing.name,
        stock,
        priced: priceCents !== null,
        pendingNcm: counted.pendingNcm,
        quantity,
      }
    }

    const quotaError = await assertFreeQuota(orgId, 'catalogItems')
    if (quotaError) return fail(quotaError)

    const known = await knownProduct(gtin14)
    const name = known?.name ?? placeholderName(gtin14)
    const now = new Date().toISOString()
    await insertCatalogItem(
      toCatalogItem({
        id: newId(),
        orgId,
        kind: 'product',
        name,
        categoryId: null,
        priceCents: priceCents ?? 0,
        commission: null,
        unitId: activeUnitId,
        publicVisible: false,
        priceVisibility: 'visible',
        active: priceCents !== null && !needsNcm,
        sku: null,
        unitStock: { [activeUnitId]: quantity },
        measureUnit: 'un',
        gtin14,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      }),
    )
    if (known === null || !known.wellNamed) await requestProductEnrichment(orgId, gtin14)
    revalidatePath('/catalog')
    return {
      ok: true,
      outcome: 'created',
      gtin14,
      code,
      name,
      stock: quantity,
      priced: priceCents !== null,
      pendingNcm: needsNcm,
      quantity,
    }
  } catch (err) {
    logger.error('scan failed', { scope: 'scanProductAction', err })
    return fail(messageForCategory(classifyError(err)))
  }
}

async function ncmMissingFor(orgId: string, gtin14: string): Promise<boolean> {
  const [invoicesGoods, knownNcm] = await Promise.all([
    orgInvoicesGoods(orgId),
    knownNcmForGtin(gtin14),
  ])
  return invoicesGoods && knownNcm === null
}

const UnitStock = z.record(z.string(), z.number())

const GTIN14 = /^[0-9]{14}$/
const MAX_REFRESH = 50

/** @remarks Current catalog names of the scanned GTINs, so the session list picks up enriched names. */
export async function scannedNamesAction(
  gtins: readonly string[],
): Promise<Record<string, string>> {
  const r = await requireCan('canManageCatalog')
  const wanted = gtins.filter((gtin14) => GTIN14.test(gtin14)).slice(0, MAX_REFRESH)
  if (!r.ok || wanted.length === 0) return {}
  try {
    const db = await sessionDb()
    const rows = must(
      await db
        .from('catalog_items')
        .select('gtin14, name')
        .eq('org_id', r.ctx.membership.orgId)
        .eq('kind', 'product')
        .in('gtin14', wanted),
    )
    return Object.fromEntries(rows.flatMap((row) => (row.gtin14 ? [[row.gtin14, row.name]] : [])))
  } catch (err) {
    logger.warn('scan names refresh failed', { scope: 'scannedNamesAction', err })
    return {}
  }
}

const STOCK_WRITE_ATTEMPTS = 3
const STOCK_BUSY = 'O estoque deste item mudou ao mesmo tempo. Tente de novo.'

type Db = Awaited<ReturnType<typeof sessionDb>>

async function readScanned(db: Db, orgId: string, unitId: string, gtin14: string) {
  return must(
    await db
      .from('catalog_items')
      .select('id, name, ncm, unit_stock, updated_at')
      .eq('org_id', orgId)
      .eq('unit_id', unitId)
      .eq('kind', 'product')
      .eq('gtin14', gtin14)
      .limit(1),
  )[0]
}

/** @remarks Writes only over the version just read, so a sale closing or another scanner counting at the same time is never overwritten; the caller reads again and retries. */
async function writeIfUnchanged(
  db: Db,
  orgId: string,
  item: { id: string; updated_at: string },
  patch: TablesUpdate<'catalog_items'>,
): Promise<boolean> {
  const rows = must(
    await db
      .from('catalog_items')
      .update({ ...patch })
      .eq('org_id', orgId)
      .eq('id', item.id)
      .eq('updated_at', item.updated_at)
      .select('id'),
  )
  return rows.length > 0
}

async function countIn(
  db: Db,
  input: {
    orgId: string
    unitId: string
    gtin14: string
    quantity: number
    priceCents: number | null
    needsNcm: boolean
  },
): Promise<{ name: string; stock: number; pendingNcm: boolean } | 'missing' | 'busy'> {
  for (let attempt = 0; attempt < STOCK_WRITE_ATTEMPTS; attempt++) {
    const item = await readScanned(db, input.orgId, input.unitId, input.gtin14)
    if (item === undefined) return 'missing'
    const unitStock = UnitStock.parse(item.unit_stock)
    const stock = (unitStock[input.unitId] ?? 0) + input.quantity
    const pendingNcm = item.ncm === null && input.needsNcm
    const patch: TablesUpdate<'catalog_items'> = {
      unit_stock: withStockAt(unitStock, input.unitId, stock),
    }
    if (input.priceCents !== null) patch.price_cents = input.priceCents
    if (input.priceCents !== null && !pendingNcm) patch.active = true
    const written = await writeIfUnchanged(db, input.orgId, item, patch)
    if (written) return { name: item.name, stock, pendingNcm }
  }
  return 'busy'
}

export type ScanRowResult =
  | { readonly ok: true; readonly gtin14: string; readonly name: string; readonly stock: number }
  | { readonly ok: false; readonly error: string }

async function updateScannedItem(
  formData: FormData,
  change: (current: { name: string; stock: number }) => { name: string; stock: number } | string,
): Promise<ScanRowResult> {
  const gtin14 = formString(formData, 'gtin14')
  if (!GTIN14.test(gtin14)) return { ok: false, error: 'Item inválido' }
  const r = await requireCan('canManageCatalog')
  if (!r.ok) return { ok: false, error: r.error }
  const orgId = r.ctx.membership.orgId
  try {
    const db = await sessionDb()
    const { activeUnitId } = await resolveActiveUnit(r.ctx.membership)
    if (activeUnitId === null) return { ok: false, error: 'Item não encontrado' }
    let next: { name: string; stock: number } | null = null
    for (let attempt = 0; attempt < STOCK_WRITE_ATTEMPTS && next === null; attempt++) {
      const item = await readScanned(db, orgId, activeUnitId, gtin14)
      if (item === undefined) return { ok: false, error: 'Item não encontrado' }
      const unitStock = UnitStock.parse(item.unit_stock)
      const wanted = change({ name: item.name, stock: unitStock[activeUnitId] ?? 0 })
      if (typeof wanted === 'string') return { ok: false, error: wanted }
      const written = await writeIfUnchanged(db, orgId, item, {
        name: wanted.name,
        unit_stock: withStockAt(unitStock, activeUnitId, wanted.stock),
      })
      if (written) next = wanted
    }
    if (next === null) return { ok: false, error: STOCK_BUSY }
    revalidatePath('/catalog')
    return { ok: true, gtin14, ...next }
  } catch (err) {
    logger.error('scan row update failed', { scope: 'updateScannedItem', err })
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}

/** @remarks Names a scanned item by hand; a typed name is the org's and is never replaced. */
export async function nameScannedItemAction(
  _previous: ScanRowResult | null,
  formData: FormData,
): Promise<ScanRowResult> {
  const name = formString(formData, 'name').trim()
  return updateScannedItem(formData, (current) =>
    name.length < 2 ? 'Nome muito curto' : { ...current, name },
  )
}

/** @remarks Undoes one unit of a mistaken scan in the active unit's count. */
export async function undoScanAction(
  _previous: ScanRowResult | null,
  formData: FormData,
): Promise<ScanRowResult> {
  return updateScannedItem(formData, (current) => ({
    ...current,
    stock: current.stock - 1,
  }))
}
