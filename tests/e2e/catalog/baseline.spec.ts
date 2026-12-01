import { z } from 'zod'
import { expect, test } from '../fixtures'
import { rowRef } from '../helpers/admin-db'
import { pgReadProjection, seedCatalogItem, seedCategory } from '../helpers/session'

const ServiceRow = z.object({
  kind: z.string(),
  name: z.string(),
  duration_minutes: z.union([z.string(), z.number(), z.null()]),
})
const ProductRow = z.object({
  kind: z.string(),
  sku: z.union([z.string(), z.null()]),
  stock: z.union([z.string(), z.number(), z.null()]),
})
const DegenerateRow = z.object({
  kind: z.string(),
  category_id: z.union([z.string(), z.null()]),
  commission: z.unknown(),
})

const decodeService = (value: unknown) => ServiceRow.parse(value)
const decodeProduct = (value: unknown) => ProductRow.parse(value)
const decodeDegenerate = (value: unknown) => DegenerateRow.parse(value)

function asNumber(value: string | number | null): number | null {
  return value === null ? null : Number(value)
}

test.describe('CatalogItem — baseline (#1002)', () => {
  test('coleção vazia: projeção ausente lê como null', async ({ org }) => {
    const row = await pgReadProjection('catalog_items', rowRef(org.orgId, 'inexistente'))
    expect(row).toBeNull()
  })

  test('cria (seed) → lê projeção → ambos os kinds projetam', async ({ org }) => {
    const corteCatId = await seedCategory(org.orgId, { name: 'Corte' })
    const pomadaCatId = await seedCategory(org.orgId, { name: 'Pomada' })
    const serviceId = await seedCatalogItem(org.orgId, {
      kind: 'service',
      name: 'Corte Baseline',
      categoryId: corteCatId,
      priceCents: 5000,
      durationMinutes: 30,
      unitIds: org.unitIds,
      commission: { kind: 'percentage', value: 50 },
    })
    const productId = await seedCatalogItem(org.orgId, {
      kind: 'product',
      name: 'Pomada Baseline',
      categoryId: pomadaCatId,
      priceCents: 3000,
      sku: 'POM-1',
      stock: 10,
      unitIds: org.unitIds,
    })

    const svcRow = await pgReadProjection('catalog_items', rowRef(org.orgId, serviceId))
    const svc = decodeService(svcRow)
    expect(svc.kind).toBe('service')
    expect(svc.name).toBe('Corte Baseline')
    expect(asNumber(svc.duration_minutes)).toBe(30)

    const prodRow = await pgReadProjection('catalog_items', rowRef(org.orgId, productId))
    const prod = decodeProduct(prodRow)
    expect(prod.kind).toBe('product')
    expect(prod.sku).toBe('POM-1')
    expect(asNumber(prod.stock)).toBe(10)
  })

  test('dado degenerado (produto sem categoria e sem comissão) projeta', async ({ org }) => {
    const id = await seedCatalogItem(org.orgId, {
      kind: 'product',
      name: 'Item Degenerado',
      categoryId: null,
      commission: null,
      priceCents: 0,
      stock: 0,
      sku: null,
      unitIds: org.unitIds,
      active: false,
    })
    const row = await pgReadProjection('catalog_items', rowRef(org.orgId, id))
    const degenerate = decodeDegenerate(row)
    expect(degenerate.category_id).toBeNull()
    expect(degenerate.commission).toBeNull()
    expect(degenerate.kind).toBe('product')
  })
})
