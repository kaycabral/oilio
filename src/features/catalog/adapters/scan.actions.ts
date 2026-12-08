'use server'

import { stockUnitFor, withStockAt } from '@/domain'
import { insertCatalogItem, toCatalogItem } from '@/features/catalog/adapters/catalog-item-write'
import { parseScanInput, placeholderName, type ScanResult } from '@/features/catalog/core/scan'
import { lookupByGtin } from '@/product'
import { assertFreeQuota } from '@/shared/billing/free-quota'
import { sessionDb } from '@/shared/db/client'
import { newId } from '@/shared/db/new-id'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formString } from '@/shared/form-data'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { requireCan } from '@/shared/org/membership'
import { listUnitIds } from '@/shared/org/unit-read'
import { getProductSource } from '@/shared/product/product-source'
import { resolveBaseUrl } from '@/shared/site-url'
import { logger } from '@cbrl/log'
import { revalidatePath } from 'next/cache'
import { after } from 'next/server'
import { z } from 'zod'

const WELL_NAMED_SCORE = 75

async function requestEnrichment(orgId: string, gtin14: string): Promise<void> {
  const db = await sessionDb()
  const queued = must(
    await db.rpc('request_product_enrichment', { p_org_id: orgId, p_gtin14: gtin14 }),
  )
  const secret = process.env.CRON_SECRET
  if (!queued || !secret) return
  const baseUrl = await resolveBaseUrl()
  after(async () => {
    try {
      await fetch(`${baseUrl}/api/cron/enrich-products?gtin14=${gtin14}`, {
        method: 'POST',
        headers: { authorization: `Bearer ${secret}` },
      })
    } catch (err) {
      logger.warn('enrichment trigger failed; the daily cron retries', { scope: 'scan', err })
    }
  })
}

async function knownProduct(gtin14: string): Promise<{ name: string; wellNamed: boolean } | null> {
  const result = await lookupByGtin(await getProductSource(), gtin14)
  if (result.kind !== 'hit') return null
  const db = await sessionDb()
  const row = must(
    await db.from('products').select('name_score').eq('gtin14', gtin14).maybeSingle(),
  )
  return { name: result.product.name, wellNamed: (row?.name_score ?? 0) >= WELL_NAMED_SCORE }
}

/**
 * @remarks One scan of the "Escanear produtos" mode: an item the org already has
 * gets the quantity added to its stock (and the price, when typed); a new code
 * becomes a product named from the shared base, or a placeholder while the base
 * looks it up. Without a price the new item stays inactive, out of sale.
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
    const existing = must(
      await db
        .from('catalog_items')
        .select('id, name, unit_stock, unit_ids')
        .eq('org_id', orgId)
        .eq('kind', 'product')
        .eq('gtin14', gtin14)
        .limit(1),
    )[0]

    if (existing !== undefined) {
      const unitStock = UnitStock.parse(existing.unit_stock)
      const stockUnitId = stockUnitFor(UnitIds.parse(existing.unit_ids), activeUnitId)
      const stock = (unitStock[stockUnitId] ?? 0) + quantity
      must(
        await db
          .from('catalog_items')
          .update({
            unit_stock: withStockAt(unitStock, stockUnitId, stock),
            ...(priceCents === null ? {} : { price_cents: priceCents, active: true }),
            updated_at: new Date().toISOString(),
          })
          .eq('org_id', orgId)
          .eq('id', existing.id),
      )
      revalidatePath('/catalog')
      return {
        ok: true,
        outcome: 'counted',
        gtin14,
        code,
        name: existing.name,
        stock,
        priced: priceCents !== null,
        quantity,
      }
    }

    const quotaError = await assertFreeQuota(orgId, 'catalogItems')
    if (quotaError) return fail(quotaError)
    const unitIds = activeUnitId !== null ? [activeUnitId] : await listUnitIds(orgId)
    if (unitIds.length === 0)
      return fail('Cadastre ao menos uma unidade antes de escanear produtos.')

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
        unitIds,
        unitOverrides: null,
        publicVisible: false,
        priceVisibility: 'visible',
        active: priceCents !== null,
        sku: null,
        unitStock: { [stockUnitFor(unitIds, activeUnitId)]: quantity },
        measureUnit: 'un',
        gtin14,
        archivedAt: null,
        createdAt: now,
        updatedAt: now,
      }),
    )
    if (known === null || !known.wellNamed) await requestEnrichment(orgId, gtin14)
    revalidatePath('/catalog')
    return {
      ok: true,
      outcome: 'created',
      gtin14,
      code,
      name,
      stock: quantity,
      priced: priceCents !== null,
      quantity,
    }
  } catch (err) {
    logger.error('scan failed', { scope: 'scanProductAction', err })
    return fail(messageForCategory(classifyError(err)))
  }
}

const UnitStock = z.record(z.string(), z.number())
const UnitIds = z.array(z.string())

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
    const item = must(
      await db
        .from('catalog_items')
        .select('id, name, unit_stock, unit_ids')
        .eq('org_id', orgId)
        .eq('kind', 'product')
        .eq('gtin14', gtin14)
        .limit(1),
    )[0]
    if (item === undefined) return { ok: false, error: 'Item não encontrado' }
    const unitStock = UnitStock.parse(item.unit_stock)
    const stockUnitId = stockUnitFor(UnitIds.parse(item.unit_ids), activeUnitId)
    const next = change({ name: item.name, stock: unitStock[stockUnitId] ?? 0 })
    if (typeof next === 'string') return { ok: false, error: next }
    must(
      await db
        .from('catalog_items')
        .update({
          name: next.name,
          unit_stock: withStockAt(unitStock, stockUnitId, next.stock),
          updated_at: new Date().toISOString(),
        })
        .eq('org_id', orgId)
        .eq('id', item.id),
    )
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
