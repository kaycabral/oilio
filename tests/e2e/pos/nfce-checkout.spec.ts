import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import {
  FAKE_SEFAZ_SERIES,
  readFiscalStatuses,
  readOrderStatus,
  seedFiscalProduct,
  seedFiscalUnit,
  SEFAZ_ROUNDTRIP,
} from '../helpers/fiscal'
import type { SeededOrg } from '../helpers/session'

const FISCAL_ORG = {
  unitCount: 1,
  memberOperationCount: 1,
  memberOperationOperationalStatus: 'operational',
  hasBusinessHours: true,
  slotMinutes: 30,
} as const

async function sellOne(page: Page, productName: string): Promise<void> {
  await page.goto('/pos')
  await expect(page.getByText('Carregando o catálogo…')).toHaveCount(0)
  const scan = page.getByRole('combobox', { name: 'Código de barras ou nome do produto' })
  await scan.fill(productName)
  await expect(page.getByRole('option', { name: new RegExp(productName) })).toBeVisible()
  await scan.press('Enter')
  await expect(
    page.getByRole('list', { name: 'Itens da venda' }).getByRole('listitem'),
  ).toHaveCount(1)
  await page.keyboard.press('F2')
  await scan.press('Enter')
  await expect(page.getByRole('heading', { name: 'Venda concluída' })).toBeVisible()
}

async function lastOrderId(orgId: string): Promise<string> {
  const { data } = await adminDb()
    .from('orders')
    .select('id')
    .eq('org_id', orgId)
    .order('created_at', { ascending: false })
    .limit(1)
    .single()
  return data!.id
}

async function fiscalUnit(org: SeededOrg, extra: { autoIssue?: boolean; outage?: boolean }) {
  const unitId = org.unitIds[0]!
  await seedFiscalUnit({
    orgId: org.orgId,
    unitId,
    ownerEmail: org.email,
    ownerPassword: org.password,
    autoIssue: extra.autoIssue,
    offlineContingency: extra.outage,
    nfceSeries: extra.outage ? FAKE_SEFAZ_SERIES.outageOnNormalEmission : undefined,
  })
  return unitId
}

test.describe('NFC-e no Caixa (#490)', () => {
  test.describe.configure({ timeout: 120_000 })
  test.use({ orgInput: FISCAL_ORG })

  test('com a emissão automática, finalizar a venda já emite a NFC-e', async ({
    org,
    authedPage: page,
  }) => {
    const unitId = await fiscalUnit(org, { autoIssue: true })
    await seedFiscalProduct(org.orgId, unitId, {
      name: 'Cimento CP-II',
      priceCents: 4500,
      stock: 10,
    })

    await sellOne(page, 'Cimento CP-II')
    await expect(page.getByText('NFC-e autorizada')).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(page.getByRole('button', { name: 'Emitir NFC-e' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Imprimir e próxima venda' })).toBeVisible()
    expect(
      await readFiscalStatuses('fiscal_documents', org.orgId, await lastOrderId(org.orgId)),
    ).toEqual(['authorized'])

    await page.getByRole('button', { name: 'Próxima venda', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Venda concluída' })).toHaveCount(0)
    await expect(
      page.getByRole('combobox', { name: 'Código de barras ou nome do produto' }),
    ).toBeFocused()
  })

  test('sem resposta da SEFAZ, a venda fecha e a nota sai em contingência', async ({
    org,
    authedPage: page,
  }) => {
    const unitId = await fiscalUnit(org, { autoIssue: true, outage: true })
    await seedFiscalProduct(org.orgId, unitId, { name: 'Tinta 18L', priceCents: 9000, stock: 5 })

    await sellOne(page, 'Tinta 18L')
    await expect(page.getByText(/NFC-e emitida em contingência/)).toBeVisible(SEFAZ_ROUNDTRIP)
    const orderId = await lastOrderId(org.orgId)
    expect(await readOrderStatus(org.orgId, orderId)).toBe('closed')
    expect(await readFiscalStatuses('fiscal_documents', org.orgId, orderId)).toEqual([
      'contingency',
    ])
  })

  test('sem a emissão automática, o operador emite pelo botão e acha a venda nas últimas vendas', async ({
    org,
    authedPage: page,
  }) => {
    const unitId = await fiscalUnit(org, {})
    await seedFiscalProduct(org.orgId, unitId, { name: 'Areia Média', priceCents: 1200, stock: 10 })

    await sellOne(page, 'Areia Média')
    const orderId = await lastOrderId(org.orgId)
    expect(await readFiscalStatuses('fiscal_documents', org.orgId, orderId)).toEqual([])
    await page.getByRole('button', { name: 'Emitir NFC-e' }).click()
    await expect(page.getByText('NFC-e autorizada')).toBeVisible(SEFAZ_ROUNDTRIP)
    await page.getByRole('button', { name: 'Próxima venda', exact: true }).click()

    await page.getByRole('button', { name: 'Últimas vendas' }).click()
    const dialog = page.getByRole('dialog', { name: 'Últimas vendas' })
    const sales = dialog.getByRole('list', { name: 'Vendas do caixa' })
    await expect(sales.getByRole('listitem')).toHaveCount(1)
    await expect(sales).toContainText('Nota autorizada')
    await sales.getByRole('button', { name: /R\$ 12,00/ }).click()
    await expect(dialog.getByRole('button', { name: 'Reimprimir cupom' })).toBeVisible()
    await expect(dialog.getByRole('region', { name: 'Nota fiscal' })).toContainText('Autorizada')

    await dialog.getByRole('button', { name: 'Cancelar venda' }).click()
    const confirm = page.getByRole('alertdialog', { name: 'Cancelar esta venda?' })
    await confirm.getByRole('button', { name: 'Cancelar venda' }).click()
    await expect(confirm).toBeHidden(SEFAZ_ROUNDTRIP)
    await expect(dialog.getByText('Nenhuma venda ainda.')).toBeVisible()
    expect(await readOrderStatus(org.orgId, orderId)).toBe('cancelled')
    expect(await readFiscalStatuses('fiscal_documents', org.orgId, orderId)).toEqual(['cancelled'])
  })
})
