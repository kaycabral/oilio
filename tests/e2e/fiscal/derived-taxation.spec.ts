import { computeCheckDigit } from '@/product'
import { toJsonValue } from '@/shared/db/mappers/json'
import { must } from '@/shared/db/query'
import { companyFiscal } from '@/shared/fixtures/seed-domain-builders'
import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import {
  SEFAZ_ROUNDTRIP,
  seedFiscalProduct,
  seedFiscalSale,
  seedFiscalUnit,
} from '../helpers/fiscal'
import type { SeededOrg } from '../helpers/session'
import { deleteProductBaseForWorker, seedProductBase } from '../helpers/session'
import { FiscalSettingsPage } from '../pages'

const FISCAL_ORG = {
  unitCount: 1,
  memberOperationCount: 1,
  memberOperationOperationalStatus: 'operational',
  hasBusinessHours: true,
  slotMinutes: 30,
} as const

function baseGtin(workerIndex: number): string {
  const data12 = `7894900568${String(workerIndex % 100).padStart(2, '0')}`
  return `0${data12}${computeCheckDigit(data12)}`
}

type Seeded = { orderId: string; baseItemId: string; storeItemId: string }

async function seedMix(org: SeededOrg, gtin14: string): Promise<Seeded> {
  const unitId = org.unitIds[0]!
  await seedFiscalUnit({
    orgId: org.orgId,
    unitId,
    ownerEmail: org.email,
    ownerPassword: org.password,
  })
  await seedProductBase({ gtin14, name: 'Tinta acrílica base 18L' })
  must(
    await adminDb()
      .from('products')
      .update({ ncm: '32081010', cest: '2400100', utrib: 'UN' })
      .eq('gtin14', gtin14),
  )
  const baseItemId = await seedFiscalProduct(org.orgId, unitId, {
    name: 'Tinta acrílica 18L',
    priceCents: 30000,
    stock: 5,
    gtin14,
    ncm: '84713012',
    fiscal: { origin: '0' },
  })
  const storeItemId = await seedFiscalProduct(org.orgId, unitId, {
    name: 'Kit da casa',
    priceCents: 2000,
    stock: 5,
    ncm: '84713012',
    fiscal: { origin: '1' },
  })
  const orderId = await seedFiscalSale({
    orgId: org.orgId,
    unitId,
    attributedUserId: org.uid,
    lines: [
      {
        kind: 'product',
        refId: baseItemId,
        name: 'Tinta acrílica 18L',
        quantity: 1,
        unitPriceCents: 30000,
      },
      {
        kind: 'product',
        refId: storeItemId,
        name: 'Kit da casa',
        quantity: 1,
        unitPriceCents: 2000,
      },
    ],
  })
  return { orderId, baseItemId, storeItemId }
}

async function issueNfce(page: Page, orderId: string): Promise<void> {
  await page.goto(`/orders/${orderId}`)
  const panel = page.getByRole('region', { name: 'Nota fiscal', exact: true })
  await panel.getByRole('button', { name: 'Emitir NFC-e' }).click()
  await expect(panel.getByText('Autorizada', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)
}

async function readDocument(orgId: string, orderId: string) {
  return must(
    await adminDb()
      .from('fiscal_documents')
      .select('status, taxation, xml')
      .eq('org_id', orgId)
      .eq('order_id', orderId)
      .single(),
  )
}

async function openItem(page: Page, itemId: string): Promise<void> {
  await page.goto(`/catalog?edit=${itemId}`)
  await expect(page.getByRole('dialog', { name: 'Editar item' })).toBeVisible()
}

test.describe('Tributação calculada pela Oilio (#568)', () => {
  test.describe.configure({ timeout: 150_000 })
  test.use({ orgInput: FISCAL_ORG })

  test.beforeEach(async ({}, testInfo) => {
    await deleteProductBaseForWorker([baseGtin(testInfo.parallelIndex)])
  })

  test('base e loja saem pela regra e a nota registra a origem de cada campo', async ({
    org,
    authedPage,
  }, testInfo) => {
    const seeded = await seedMix(org, baseGtin(testInfo.parallelIndex))

    const fiscal = new FiscalSettingsPage(authedPage)
    await fiscal.goto()
    await expect(fiscal.group('Tributação dos produtos')).toHaveCount(0)

    await openItem(authedPage, seeded.storeItemId)
    const identification = authedPage.getByRole('group', { name: 'Identificação fiscal' })
    await expect(identification).toBeVisible()
    await expect(identification.getByText(/calculado pela regra/)).toBeVisible()
    await expect(authedPage.locator('input[name="fiscalCfop"]')).toHaveCount(0)
    await expect(authedPage.locator('input[name="fiscalOrigin"]')).toHaveValue('1')

    await openItem(authedPage, seeded.baseItemId)
    await expect(
      authedPage.getByRole('group', { name: /Identificação fiscal|Tributação/ }),
    ).toHaveCount(0)

    await issueNfce(authedPage, seeded.orderId)
    const doc = await readDocument(org.orgId, seeded.orderId)
    expect(doc.status).toBe('authorized')
    expect(doc.taxation).toMatchObject({
      mode: 'derived',
      items: [
        {
          ncm: '32081010',
          cest: '2400100',
          st: true,
          sources: { ncm: 'base', cest: 'base', taxation: 'rule' },
          fiscal: { cfop: '5405', icms: { code: '500' } },
        },
        {
          ncm: '84713012',
          st: false,
          sources: { ncm: 'store', taxation: 'rule' },
          fiscal: { cfop: '5102', icms: { code: '102' }, origin: '1' },
        },
      ],
    })
    expect(doc.xml).toContain('<NCM>32081010</NCM>')
    expect(doc.xml).toContain('<CFOP>5405</CFOP>')
  })

  test('unidade só com NF-e informa o regime normal, guardado na própria unidade', async ({
    org,
    authedPage,
  }) => {
    const unitId = org.unitIds[0]!
    const { cnpj } = await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    const now = new Date().toISOString()
    must(
      await adminDb()
        .from('units')
        .update({
          fiscal: toJsonValue(companyFiscal(cnpj, now, { isMei: false, taxRegime: 'other' })),
          normal_regime: null,
        })
        .eq('id', unitId),
    )
    must(await adminDb().from('unit_nfce_settings').delete().eq('unit_id', unitId))

    const fiscal = new FiscalSettingsPage(authedPage)
    await fiscal.goto()
    const group = fiscal.group('Tributação dos produtos')
    await expect(group.getByRole('alert')).toContainText('não saem até o regime ser informado')
    await group.getByLabel('Regime tributário').click()
    await authedPage.getByRole('option', { name: 'Lucro Presumido' }).click()
    await group.getByRole('button', { name: 'Salvar' }).click()
    await expect(authedPage.getByText('Regime tributário salvo')).toBeVisible()

    const saved = must(
      await adminDb().from('units').select('normal_regime').eq('id', unitId).single(),
    )
    expect(saved.normal_regime).toBe('presumido')
  })
})
