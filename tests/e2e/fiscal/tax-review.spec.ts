import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import { seedFiscalProduct, seedFiscalUnit } from '../helpers/fiscal'
import { fillCatalogName } from '../helpers/forms'

test.describe('Tributação sugerida pela lista de ST do estado', () => {
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

  test('o gerente revisa e aplica CFOP, CSOSN e CEST do catálogo', async ({ org, authedPage }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    const cement = await seedFiscalProduct(org.orgId, unitId, {
      name: 'Cimento CP II 50kg',
      priceCents: 3990,
      stock: 10,
      ncm: '25232910',
      fiscal: { origin: '0', cfop: '5102', icms: { code: '102' } },
    })
    const hoe = await seedFiscalProduct(org.orgId, unitId, {
      name: 'Enxada larga',
      priceCents: 4990,
      stock: 5,
      ncm: '82013000',
      fiscal: { origin: '0', cfop: '5405', icms: { code: '500' } },
    })
    await seedFiscalProduct(org.orgId, unitId, {
      name: 'Carro de mão',
      priceCents: 19900,
      stock: 2,
      ncm: '87169090',
    })

    await authedPage.goto('/catalog/tax-review')
    await expect(authedPage.getByRole('heading', { name: 'Revisar tributação' })).toBeVisible()
    const toReview = authedPage.getByRole('region', { name: 'Para revisar' })
    await expect(toReview.getByText('Carro de mão', { exact: true })).toBeVisible()
    const suggestions = authedPage.getByRole('region', { name: 'Sugestões' })
    await expect(
      suggestions.getByText('Sugerido: CFOP 5405 · CSOSN 500 · CEST 05.001.00'),
    ).toBeVisible()
    await authedPage.getByRole('button', { name: 'Aplicar 2 sugestões' }).click()
    await expect(authedPage.getByText('2 produtos atualizados.')).toBeVisible()

    const { data } = await adminDb()
      .from('catalog_items')
      .select('id, cest, fiscal')
      .eq('org_id', org.orgId)
      .in('id', [cement, hoe])
    const byId = new Map((data ?? []).map((row) => [row.id, row]))
    expect(byId.get(cement)).toMatchObject({
      cest: '0500100',
      fiscal: { cfop: '5405', icms: { code: '500' }, origin: '0' },
    })
    expect(byId.get(hoe)).toMatchObject({
      cest: null,
      fiscal: { cfop: '5102', icms: { code: '102' }, origin: '0' },
    })
  })

  test('o cadastro sugere a tributação quando o NCM muda', async ({ org, authedPage }) => {
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    await authedPage.goto('/catalog?new=product')
    await fillCatalogName(authedPage, 'Tinta acrílica 18L')
    const ncm = authedPage.locator('input[name="ncm"]')
    await ncm.fill('32091010')
    await ncm.blur()
    await expect(
      authedPage.getByText('Sugestão: CFOP 5405 · CSOSN 500 · CEST 24.001.00'),
    ).toBeVisible()
    await authedPage.getByRole('button', { name: 'Aplicar', exact: true }).click()
    await expect(authedPage.locator('input[name="fiscalCfop"]')).toHaveValue('5405')
    await expect(authedPage.locator('input[name="fiscalIcmsCode"]')).toHaveValue('500')
    await expect(authedPage.locator('input[name="cest"]')).toHaveValue('2400100')
  })
})
