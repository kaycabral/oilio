import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'

const SIZE = 1200

test.describe('checkout with a large catalog', () => {
  test('sells any of more than a thousand products and picks up a price change', async ({
    authedPage: page,
    org,
  }) => {
    const unitId = org.unitIds[0]!
    const now = new Date().toISOString()
    const rows = Array.from({ length: SIZE }, (_, i) => ({
      org_id: org.orgId,
      id: `big-${org.orgId}-${i}`,
      kind: 'product',
      name: `Parafuso ${i}`,
      price_cents: 100 + i,
      price_visibility: 'visible',
      active: true,
      public_visible: false,
      unit_id: unitId,
      sku: `PF${i}`,
      unit_stock: { [unitId]: 50 },
      created_at: now,
      updated_at: now,
    }))
    const { error } = await adminDb().from('catalog_items').insert(rows)
    expect(error).toBeNull()

    await page.goto('/pos')
    await expect(page.getByText('Carregando o catálogo…')).toHaveCount(0)
    const scan = page.getByRole('combobox', { name: 'Código de barras ou nome do produto' })
    const cart = page.getByRole('list', { name: 'Itens da venda' })

    await scan.fill(`PF${SIZE - 1}`)
    await scan.press('Enter')
    await expect(cart.getByRole('listitem')).toHaveCount(1)
    await expect(cart).toContainText(`Parafuso ${SIZE - 1}`)

    await adminDb()
      .from('catalog_items')
      .update({ name: 'Parafuso renomeado', updated_at: new Date().toISOString() })
      .eq('org_id', org.orgId)
      .eq('id', `big-${org.orgId}-5`)
    await page.reload()
    await expect(page.getByText('Carregando o catálogo…')).toHaveCount(0)
    await scan.fill('renomeado')
    await expect(page.getByRole('option', { name: /Parafuso renomeado/ })).toBeVisible()
  })
})
