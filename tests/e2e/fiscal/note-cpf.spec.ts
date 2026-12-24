import { must } from '@/shared/db/query'
import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import {
  seedFiscalProduct,
  seedFiscalSale,
  seedFiscalUnit,
  SEFAZ_ROUNDTRIP,
} from '../helpers/fiscal'
import { seedCustomer, uniqueWhatsapp, type SeededOrg } from '../helpers/session'

const FISCAL_ORG = {
  unitCount: 1,
  memberOperationCount: 1,
  memberOperationOperationalStatus: 'operational',
  hasBusinessHours: true,
  slotMinutes: 30,
} as const

const MARIA_CPF = '52998224725'
const OTHER_CPF = '39053344705'

async function customerWith(orgId: string, name: string, cpf: string | null): Promise<string> {
  const customerId = await seedCustomer(orgId, { name, mobile: uniqueWhatsapp() })
  if (cpf === null) return customerId
  const db = adminDb()
  const row = must(
    await db.from('customers').select('user_id').eq('org_id', orgId).eq('id', customerId).single(),
  )
  must(
    await db
      .from('users')
      .update({
        tax_identity: { kind: 'individual', taxId: cpf, ieIndicator: 9, stateRegistration: null },
      })
      .eq('uid', row.user_id),
  )
  return customerId
}

async function lastSale(orgId: string) {
  const db = adminDb()
  const order = must(
    await db
      .from('orders')
      .select('id, customer_id')
      .eq('org_id', orgId)
      .order('created_at', { ascending: false })
      .limit(1)
      .single(),
  )
  const documents = must(
    await db
      .from('fiscal_documents')
      .select('buyer_tax_id, status')
      .eq('org_id', orgId)
      .eq('order_id', order.id),
  )
  return { orderId: order.id, customerId: order.customer_id, documents }
}

async function customerCount(orgId: string): Promise<number> {
  const { count } = await adminDb()
    .from('customers')
    .select('id', { count: 'exact', head: true })
    .eq('org_id', orgId)
  return count ?? 0
}

async function fiscalPos(org: SeededOrg, productName: string): Promise<void> {
  const unitId = org.unitIds[0]!
  await seedFiscalUnit({
    orgId: org.orgId,
    unitId,
    ownerEmail: org.email,
    ownerPassword: org.password,
    autoIssue: true,
  })
  await seedFiscalProduct(org.orgId, unitId, { name: productName, priceCents: 4500, stock: 10 })
}

async function scanOne(page: Page, productName: string) {
  await page.goto('/pos')
  await expect(page.getByText('Carregando o catálogo…')).toHaveCount(0)
  const scan = page.getByRole('combobox', { name: 'Código de barras ou nome do produto' })
  await scan.fill(productName)
  await expect(page.getByRole('option', { name: new RegExp(productName) })).toBeVisible()
  await scan.press('Enter')
  await expect(
    page.getByRole('list', { name: 'Itens da venda' }).getByRole('listitem'),
  ).toHaveCount(1)
  return scan
}

async function finishWithPix(page: Page) {
  await page.keyboard.press('F2')
  await page.getByRole('combobox', { name: 'Código de barras ou nome do produto' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Venda concluída' })).toBeVisible()
  await expect(page.getByText('NFC-e autorizada')).toBeVisible(SEFAZ_ROUNDTRIP)
}

test.describe('CPF na nota e cliente da venda (#485, #487)', () => {
  test.describe.configure({ timeout: 120_000 })
  test.use({ orgInput: FISCAL_ORG })

  test('no Caixa, o CPF digitado de um cliente vincula a venda e vai na nota', async ({
    org,
    authedPage: page,
  }) => {
    await fiscalPos(org, 'Cimento CP-II')
    const mariaId = await customerWith(org.orgId, 'Maria Nota', MARIA_CPF)
    const before = await customerCount(org.orgId)

    await scanOne(page, 'Cimento CP-II')
    await page.getByLabel('CPF na nota?').fill(MARIA_CPF)
    await expect(page.getByText('Venda vinculada a Maria Nota.')).toBeVisible()
    await finishWithPix(page)

    const sale = await lastSale(org.orgId)
    expect(sale.customerId).toBe(mariaId)
    expect(sale.documents).toEqual([{ buyer_tax_id: MARIA_CPF, status: 'authorized' }])
    expect(await customerCount(org.orgId)).toBe(before)
  })

  test('no Caixa, a nota sai no CPF de outra pessoa e a venda fica com o cliente', async ({
    org,
    authedPage: page,
  }) => {
    await fiscalPos(org, 'Tinta 18L')
    const mariaId = await customerWith(org.orgId, 'Maria Outra', MARIA_CPF)

    await scanOne(page, 'Tinta 18L')
    await page.getByRole('combobox', { name: 'Cliente (opcional)' }).click()
    await page.getByRole('option', { name: /Maria Outra/ }).click()
    const buyer = page.getByLabel('CPF na nota?')
    await expect(buyer).toHaveValue('529.982.247-25')
    await buyer.fill(OTHER_CPF)
    await finishWithPix(page)

    const sale = await lastSale(org.orgId)
    expect(sale.customerId).toBe(mariaId)
    expect(sale.documents).toEqual([{ buyer_tax_id: OTHER_CPF, status: 'authorized' }])
  })

  test('no Caixa, um CPF desconhecido vai só na nota, e o CPF se salva no cliente sem CPF', async ({
    org,
    authedPage: page,
  }) => {
    await fiscalPos(org, 'Areia Média')
    const joaoId = await customerWith(org.orgId, 'João Sem CPF', null)
    const before = await customerCount(org.orgId)

    await scanOne(page, 'Areia Média')
    await page.getByLabel('CPF na nota?').fill(OTHER_CPF)
    await expect(page.getByText(/Venda vinculada/)).toHaveCount(0)
    await page.getByRole('combobox', { name: 'Cliente (opcional)' }).click()
    await page.getByRole('option', { name: /João Sem CPF/ }).click()
    await page.getByLabel('CPF na nota?').fill(OTHER_CPF)
    await page.getByRole('button', { name: 'Salvar CPF no cadastro de João Sem CPF' }).click()
    await expect(page.getByText('CPF salvo no cadastro de João Sem CPF')).toBeVisible()
    await finishWithPix(page)

    const sale = await lastSale(org.orgId)
    expect(sale.customerId).toBe(joaoId)
    expect(sale.documents).toEqual([{ buyer_tax_id: OTHER_CPF, status: 'authorized' }])
    const joao = must(
      await adminDb()
        .from('customers')
        .select('users(tax_identity)')
        .eq('org_id', org.orgId)
        .eq('id', joaoId)
        .single(),
    )
    expect(JSON.stringify(joao)).toContain(OTHER_CPF)
    expect(await customerCount(org.orgId)).toBe(before)
  })

  test('na venda fechada, o CPF de um cliente vincula a venda e o desfazer solta', async ({
    org,
    authedPage: page,
  }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    const productId = await seedFiscalProduct(org.orgId, unitId, {
      name: 'Pomada',
      priceCents: 3000,
      stock: 5,
    })
    const mariaId = await customerWith(org.orgId, 'Maria Balcão', MARIA_CPF)
    const orderId = await seedFiscalSale({
      orgId: org.orgId,
      unitId,
      attributedUserId: org.uid,
      lines: [
        { kind: 'product', refId: productId, name: 'Pomada', quantity: 1, unitPriceCents: 3000 },
      ],
    })

    await page.goto(`/orders/${orderId}`)
    const panel = page.getByRole('region', { name: 'Nota fiscal', exact: true })
    await panel.getByLabel(/CPF ou CNPJ/).fill(MARIA_CPF)
    await expect(panel.getByText('Venda vinculada a Maria Balcão.')).toBeVisible()
    await expect.poll(async () => (await lastSale(org.orgId)).customerId).toBe(mariaId)

    await panel.getByRole('button', { name: 'Desfazer' }).click()
    await expect(panel.getByText(/Venda vinculada/)).toHaveCount(0)
    await expect.poll(async () => (await lastSale(org.orgId)).customerId).toBeNull()

    await panel.getByRole('button', { name: 'Emitir NFC-e' }).click()
    await expect(panel.getByText('Autorizada')).toBeVisible(SEFAZ_ROUNDTRIP)
    const sale = await lastSale(org.orgId)
    expect(sale.customerId).toBeNull()
    expect(sale.documents).toEqual([{ buyer_tax_id: MARIA_CPF, status: 'authorized' }])
  })

  test('no Caixa sem internet, o CPF digitado vai na nota quando a venda sobe', async ({
    org,
    authedPage: page,
  }) => {
    await fiscalPos(org, 'Brita Offline')
    await page.goto('/pos')
    await expect(page.getByText('Carregando o catálogo…')).toHaveCount(0)
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await page.reload()
    await expect
      .poll(() =>
        page.evaluate(
          async () => (await caches.match('/pos', { cacheName: 'oilio-pages-v1' })) !== undefined,
        ),
      )
      .toBe(true)

    await page.context().setOffline(true)
    await page.reload()
    const scan = page.getByRole('combobox', { name: 'Código de barras ou nome do produto' })
    await expect(page.getByText(/Sem internet\. Pode continuar vendendo/)).toBeVisible()
    await scan.fill('Brita Offline')
    await expect(page.getByRole('option', { name: /Brita Offline/ })).toBeVisible()
    await scan.press('Enter')
    await page.getByLabel('CPF na nota?').fill(OTHER_CPF)
    await page.keyboard.press('F2')
    await scan.press('Enter')
    await expect(page.getByRole('heading', { name: 'Venda guardada' })).toBeVisible()

    await page.context().setOffline(false)
    await expect
      .poll(async () => (await lastSale(org.orgId).catch(() => null))?.documents ?? [], {
        timeout: 60_000,
      })
      .toEqual([{ buyer_tax_id: OTHER_CPF, status: 'authorized' }])
    await expect
      .poll(() =>
        page.evaluate(
          (key) => window.localStorage.getItem(key),
          `oilio:pos:offline-sales:${org.unitIds[0]}`,
        ),
      )
      .toBeNull()
  })
})
