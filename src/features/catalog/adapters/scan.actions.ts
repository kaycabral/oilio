'use server'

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
 * @remarks One scan of the "Bipar produtos" mode: an item the org already has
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
    const existing = must(
      await db
        .from('catalog_items')
        .select('id, name, stock')
        .eq('org_id', orgId)
        .eq('kind', 'product')
        .eq('gtin14', gtin14)
        .limit(1),
    )[0]

    if (existing !== undefined) {
      const stock = (existing.stock ?? 0) + quantity
      must(
        await db
          .from('catalog_items')
          .update({
            stock,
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
        code,
        name: existing.name,
        stock,
        priced: priceCents !== null,
        quantity,
      }
    }

    const quotaError = await assertFreeQuota(orgId, 'catalogItems')
    if (quotaError) return fail(quotaError)
    const { activeUnitId } = await resolveActiveUnit(r.ctx.membership)
    const unitIds = activeUnitId !== null ? [activeUnitId] : await listUnitIds(orgId)
    if (unitIds.length === 0) return fail('Cadastre ao menos uma unidade antes de bipar produtos.')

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
        stock: quantity,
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
