import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'

const SIZE = 1100
const LAST_EAN = '7891000099995'

test.describe('Catálogo com mais de mil itens', () => {
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

  test('acha o item que vem por último no nome, na busca do catálogo e no bipe do caixa offline', async ({
    authedPage: page,
    org,
  }) => {
    const unitId = org.unitIds[0]!
    const now = new Date().toISOString()
    const base = {
      org_id: org.orgId,
      kind: 'product',
      price_visibility: 'visible',
      public_visible: false,
      unit_id: unitId,
      unit_stock: { [unitId]: 5 },
      created_at: now,
      updated_at: now,
    }
    const rows = [
      ...Array.from({ length: SIZE }, (_, i) => ({
        ...base,
        id: `bulk-${org.orgId}-${i}`,
        name: `Arruela ${String(i).padStart(4, '0')}`,
        price_cents: 100,
        active: true,
      })),
      {
        ...base,
        id: `bulk-${org.orgId}-last`,
        name: 'Zzz Último Produto',
        price_cents: 990,
        active: true,
        gtin14: `0${LAST_EAN}`,
      },
    ]
    const { error } = await adminDb().from('catalog_items').insert(rows)
    expect(error).toBeNull()

    await page.goto('/catalog?q=Zzz')
    await expect(page.getByText('Zzz Último Produto')).toBeVisible()

    await page.goto('/pos')
    await expect(page.getByText('Carregando o catálogo…')).toHaveCount(0)
    const scan = page.getByRole('combobox', { name: 'Código de barras ou nome do produto' })
    await scan.fill('Zzz')
    await expect(page.getByRole('option', { name: /Zzz Último Produto/ })).toBeVisible()
    await page.context().setOffline(true)
    await scan.fill(LAST_EAN)
    await scan.press('Enter')
    const cart = page.getByRole('list', { name: 'Itens da venda' })
    await expect(cart).toContainText('Zzz Último Produto')
    await scan.fill('Arruela 1099')
    await expect(page.getByRole('option', { name: /Arruela 1099/ })).toBeVisible()
    await page.context().setOffline(false)
  })
})
