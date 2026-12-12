'use server'

import { DEFAULT_MEASURE_UNIT, MEASURE_UNITS } from '@/domain'
import type { PosProduct } from '@/features/pos/core/cart'
import { sessionDb } from '@/shared/db/client'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { requireCan } from '@/shared/org/membership'
import { z } from 'zod'

const PAGE = 1000
const OVERLAP_MS = 5 * 60_000

const Input = z.object({
  unitId: z.string().min(1),
  since: z.iso.datetime({ offset: true }).nullable(),
})

export type PosCatalogChange = PosProduct & { readonly sellable: boolean }

export type PosCatalogSync =
  | { readonly ok: true; readonly changes: readonly PosCatalogChange[]; readonly syncedAt: string }
  | { readonly ok: false; readonly error: string }

/**
 * @remarks The checkout's catalog, read in pages of 1000 (the Data API caps a
 * response) with only the columns the checkout uses. With `since`, only items
 * changed after it come back (with a five-minute overlap for writes committed
 * late); an item that stopped being sellable comes back with `sellable: false`
 * so the device drops it.
 */
export async function syncPosCatalog(raw: z.input<typeof Input>): Promise<PosCatalogSync> {
  const parsed = Input.safeParse(raw)
  if (!parsed.success) return { ok: false, error: 'Pedido inválido' }
  const access = await requireCan('canCharge')
  if (!access.ok) return { ok: false, error: access.error }
  const { activeUnitId } = await resolveActiveUnit(access.ctx.membership)
  if (activeUnitId !== parsed.data.unitId) return { ok: false, error: 'Unidade fora do caixa' }

  const orgId = access.ctx.membership.orgId
  const syncedAt = new Date().toISOString()
  const since = parsed.data.since
    ? new Date(Date.parse(parsed.data.since) - OVERLAP_MS).toISOString()
    : null
  const db = await sessionDb()
  const changes: PosCatalogChange[] = []
  for (let from = 0; ; from += PAGE) {
    let query = db
      .from('catalog_items')
      .select('id, name, price_cents, measure_unit, sku, gtin14, active, archived_at')
      .eq('org_id', orgId)
      .eq('unit_id', activeUnitId)
      .eq('kind', 'product')
    query =
      since === null
        ? query.eq('active', true).is('archived_at', null)
        : query.gt('updated_at', since)
    const { data, error } = await query.order('id').range(from, from + PAGE - 1)
    if (error) return { ok: false, error: 'Não foi possível carregar o catálogo' }
    for (const row of data) {
      changes.push({
        id: row.id,
        name: row.name,
        priceCents: row.price_cents,
        measureUnit:
          MEASURE_UNITS.find((unit) => unit === row.measure_unit) ?? DEFAULT_MEASURE_UNIT,
        sku: row.sku,
        gtin14: row.gtin14,
        sellable: row.active && row.archived_at === null && row.price_cents > 0,
      })
    }
    if (data.length < PAGE) break
  }
  return { ok: true, changes, syncedAt }
}
