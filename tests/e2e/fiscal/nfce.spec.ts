import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import {
  FAKE_SEFAZ_SERIES,
  HARDWARE_STORE_PRODUCTS,
  readFiscalStatuses,
  readOrderStatus,
  seedFiscalProduct,
  seedFiscalSale,
  seedFiscalUnit,
  SEFAZ_ROUNDTRIP,
  type FiscalSaleLine,
} from '../helpers/fiscal'
import { addCatalogItemToOrder } from '../helpers/orders'
import { choosePaymentMethod } from '../helpers/select'
import type { SeededOrg } from '../helpers/session'
import { FiscalSettingsPage } from '../pages'

const FISCAL_ORG = {
  unitCount: 1,
  memberOperationCount: 1,
  memberOperationOperationalStatus: 'operational',
  hasBusinessHours: true,
  slotMinutes: 30,
} as const

function nfcePanel(page: Page) {
  return page.getByRole('region', { name: 'Nota fiscal', exact: true })
}

async function seedSale(org: SeededOrg, productName: string): Promise<string> {
  const unitId = org.unitIds[0]!
  const productId = await seedFiscalProduct(org.orgId, unitId, {
    name: productName,
    priceCents: 4500,
    stock: 10,
  })
  return seedFiscalSale({
    orgId: org.orgId,
    unitId,
    attributedUserId: org.uid,
    lines: [
      { kind: 'product', refId: productId, name: productName, quantity: 1, unitPriceCents: 4500 },
    ],
  })
}

async function issueNfce(page: Page): Promise<void> {
  await nfcePanel(page).getByRole('button', { name: 'Emitir NFC-e' }).click()
}

test.describe('NFC-e pela tela contra a SEFAZ fake (#407)', () => {
  test.describe.configure({ timeout: 120_000 })
  test.use({ orgInput: FISCAL_ORG })

  test('fecha a venda, emite a NFC-e autorizada, bloqueia a NF-e e cancela', async ({
    org,
    authedPage,
  }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
      nfe: true,
    })
    await seedFiscalProduct(org.orgId, unitId, {
      name: 'Cimento CP-II',
      priceCents: 4500,
      stock: 10,
    })

    await authedPage.goto('/orders')
    await authedPage.getByRole('link', { name: 'Nova venda' }).click()
    await expect(authedPage.getByRole('dialog', { name: 'Venda avulsa' })).toBeVisible()
    await addCatalogItemToOrder(authedPage, 'Cimento CP-II')
    await choosePaymentMethod(authedPage, 'pix')
    await authedPage.getByRole('button', { name: /Fechar venda/ }).click()
    const confirmDialog = authedPage.getByRole('dialog', { name: 'Confirmar fechamento' })
    await confirmDialog.getByRole('button', { name: /Confirmar fechamento/ }).click()
    await expect(authedPage.getByText(/Fechada em/)).toBeVisible()
    const orderId = new URL(authedPage.url()).pathname.split('/')[2]!

    await issueNfce(authedPage)
    await expect(authedPage.getByText('NFC-e autorizada')).toBeVisible(SEFAZ_ROUNDTRIP)
    const panel = nfcePanel(authedPage)
    await expect(panel.getByText('Autorizada', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(panel.getByText('1 · série 1 · homologação')).toBeVisible()
    await expect(panel.getByText(/^9\d{14}$/)).toBeVisible()
    await expect(panel.getByRole('link', { name: 'Imprimir DANFE' })).toBeVisible()
    await expect(authedPage.getByRole('region', { name: 'NF-e', exact: true })).toHaveCount(0)

    await panel.getByRole('button', { name: 'Cancelar NFC-e' }).click()
    const cancelDialog = authedPage.getByRole('alertdialog', { name: 'Cancelar esta NFC-e?' })
    await cancelDialog.getByLabel('Motivo').fill('Cliente desistiu da compra no caixa')
    await cancelDialog.getByRole('button', { name: 'Cancelar NFC-e' }).click()
    await expect(cancelDialog).toBeHidden(SEFAZ_ROUNDTRIP)
    await expect(panel.getByText('Cancelada', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(panel.getByText(/^Protocolo 9\d{14}$/)).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(authedPage.getByText(/Fechada em/)).toBeVisible()
    expect(await readFiscalStatuses('fiscal_documents', org.orgId, orderId)).toEqual(['cancelled'])
  })

  test('cancelar a venda cancela a NFC-e junto, dentro do prazo da UF (#497, #473)', async ({
    org,
    authedPage,
  }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    const orderId = await seedSale(org, 'Tinta acrílica 18L')
    await authedPage.goto(`/orders/${orderId}`)
    await issueNfce(authedPage)
    const panel = nfcePanel(authedPage)
    await expect(panel.getByText('Autorizada', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(
      panel.getByText(/^Pode ser cancelada até \d{2}\/\d{2}, \d{2}:\d{2}\.$/),
    ).toBeVisible()
    await expect(authedPage.getByRole('button', { name: /Desfazer fechamento/ })).toHaveCount(0)

    await authedPage.getByRole('button', { name: 'Cancelar venda' }).click()
    const dialog = authedPage.getByRole('alertdialog', { name: 'Cancelar esta venda?' })
    await expect(dialog.getByText(/A NFC-e é cancelada na SEFAZ/)).toBeVisible()
    await dialog.getByRole('button', { name: 'Cancelar venda' }).click()
    await expect(dialog).toBeHidden(SEFAZ_ROUNDTRIP)
    await expect(authedPage.getByText('Venda e NFC-e canceladas')).toBeVisible()
    expect(await readFiscalStatuses('fiscal_documents', org.orgId, orderId)).toEqual(['cancelled'])
    await expect.poll(() => readOrderStatus(org.orgId, orderId)).toBe('cancelled')
  })

  test('pagamento dividido com troco e observação sai na NFC-e, com aviso de estoque', async ({
    org,
    authedPage,
  }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    await seedFiscalProduct(org.orgId, unitId, {
      name: 'Argamassa AC-I',
      priceCents: 4500,
      stock: 0,
    })

    await authedPage.goto('/orders')
    await authedPage.getByRole('link', { name: 'Nova venda' }).click()
    await addCatalogItemToOrder(authedPage, 'Argamassa AC-I')
    await choosePaymentMethod(authedPage, 'pix')
    await authedPage.getByRole('button', { name: /Fechar venda/ }).click()
    const confirmDialog = authedPage.getByRole('dialog', { name: 'Confirmar fechamento' })
    await expect(confirmDialog.getByText('Estoque insuficiente')).toBeVisible()
    await confirmDialog.getByLabel('Valor 1').fill('2000')
    await confirmDialog.getByRole('button', { name: 'Outra forma' }).click()
    await expect(confirmDialog.getByLabel('Valor 2')).toHaveValue('25,00')
    await confirmDialog.getByLabel('Valor recebido em dinheiro').fill('5000')
    await expect(confirmDialog.getByText('R$ 25,00').last()).toBeVisible()
    await confirmDialog.getByLabel('Observação na nota (opcional)').fill('Entregar na obra')
    await confirmDialog.getByRole('button', { name: /Confirmar fechamento/ }).click()
    await expect(authedPage.getByText(/Fechada em/)).toBeVisible()

    await issueNfce(authedPage)
    const panel = nfcePanel(authedPage)
    await expect(panel.getByText('Autorizada', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)
  })

  test('número já usado na SEFAZ é pulado e a numeração é inutilizada pela tela', async ({
    org,
    authedPage,
  }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
      nfceSeries: FAKE_SEFAZ_SERIES.numberOneAlreadyTaken,
    })
    const orderId = await seedSale(org, 'Areia lavada')

    await authedPage.goto(`/orders/${orderId}`)
    await issueNfce(authedPage)
    await expect(
      authedPage.getByText(
        'NFC-e autorizada. O número 1 já estava inutilizado ou usado na SEFAZ e foi pulado.',
      ),
    ).toBeVisible(SEFAZ_ROUNDTRIP)
    const panel = nfcePanel(authedPage)
    await expect(panel.getByText('Autorizada', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(
      panel.getByText(`2 · série ${FAKE_SEFAZ_SERIES.numberOneAlreadyTaken} · homologação`),
    ).toBeVisible()

    const fiscal = new FiscalSettingsPage(authedPage)
    await fiscal.goto()
    const settings = fiscal.group('NFC-e (cupom fiscal)')
    await settings.getByLabel('Próximo número').fill('8')
    await settings.getByRole('button', { name: 'Salvar' }).click()
    await expect(authedPage.getByText('Configuração salva')).toBeVisible()
    const voiding = fiscal.group('Inutilizar numeração da NFC-e')
    await fiscal.expand(voiding, 'Inutilizar números pulados')
    await voiding.getByLabel('Do número').fill('3')
    await voiding.getByLabel('Até o número').fill('7')
    await voiding.getByLabel('Motivo').fill('Numeros pulados por falha no caixa')
    await voiding.getByRole('button', { name: 'Inutilizar', exact: true }).click()
    await expect(authedPage.getByText('Numeração inutilizada')).toBeVisible(SEFAZ_ROUNDTRIP)
  })

  test('emite NFC-e com o mix de uma ferragem: com e sem ST, EAN, milheiro, m³ e kg', async ({
    org,
    authedPage,
  }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    const lines: FiscalSaleLine[] = []
    for (const { quantity, ...product } of HARDWARE_STORE_PRODUCTS) {
      const refId = await seedFiscalProduct(org.orgId, unitId, product)
      lines.push({
        kind: 'product',
        refId,
        name: product.name,
        quantity,
        unitPriceCents: product.priceCents,
      })
    }
    const orderId = await seedFiscalSale({
      orgId: org.orgId,
      unitId,
      attributedUserId: org.uid,
      lines,
    })

    await authedPage.goto(`/orders/${orderId}`)
    await issueNfce(authedPage)
    const panel = nfcePanel(authedPage)
    await expect(panel.getByText('Autorizada', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)
  })

  test('a série escolhida na tela é a usada na emissão', async ({ org, authedPage }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })

    const fiscal = new FiscalSettingsPage(authedPage)
    await fiscal.goto()
    const settings = fiscal.group('NFC-e (cupom fiscal)')
    await expect(settings.getByLabel('Série')).toHaveValue(String(FAKE_SEFAZ_SERIES.authorizes))
    await settings.getByLabel('Série').fill('2')
    await settings.getByRole('button', { name: 'Salvar' }).click()
    await expect(authedPage.getByText('Configuração salva')).toBeVisible()

    const orderId = await seedSale(org, 'Areia lavada')
    await authedPage.goto(`/orders/${orderId}`)
    await issueNfce(authedPage)
    const panel = nfcePanel(authedPage)
    await expect(panel.getByText('Autorizada', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(panel.getByText('1 · série 2 · homologação')).toBeVisible()
  })

  test('sem resposta da SEFAZ emite em contingência e o caixa retransmite', async ({
    org,
    authedPage,
  }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
      nfceSeries: FAKE_SEFAZ_SERIES.outageOnNormalEmission,
      offlineContingency: true,
    })
    const orderId = await seedSale(org, 'Prego 17x21')

    await authedPage.goto(`/orders/${orderId}`)
    await issueNfce(authedPage)
    await expect(
      authedPage.getByText('NFC-e emitida em contingência; será transmitida em seguida'),
    ).toBeVisible()
    const panel = nfcePanel(authedPage)
    await expect(panel.getByText('Em contingência', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(panel.getByText(/o DANFE já vale para o cliente/)).toBeVisible()

    await panel.getByRole('button', { name: 'Transmitir agora' }).click()
    await expect(panel.getByText('Autorizada', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(panel.getByText(/^9\d{14}$/)).toBeVisible()
    expect(await readFiscalStatuses('fiscal_documents', org.orgId, orderId)).toEqual(['authorized'])
  })

  test('a fila retransmite sozinha a NFC-e emitida em contingência', async ({
    org,
    authedPage,
  }) => {
    test.setTimeout(240_000)
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
      nfceSeries: FAKE_SEFAZ_SERIES.outageOnNormalEmission,
      offlineContingency: true,
    })
    const orderId = await seedSale(org, 'Tinta acrílica')

    await authedPage.goto(`/orders/${orderId}`)
    await issueNfce(authedPage)
    const panel = nfcePanel(authedPage)
    await expect(panel.getByText('Em contingência', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)

    await expect
      .poll(() => readFiscalStatuses('fiscal_documents', org.orgId, orderId), {
        timeout: 200_000,
        intervals: [5_000],
      })
      .toEqual(['authorized'])
    await authedPage.reload()
    await expect(panel.getByText('Autorizada', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)
  })
})
