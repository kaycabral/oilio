import { expect, test } from '../fixtures'
import {
  SEFAZ_ROUNDTRIP,
  readFiscalStatuses,
  readUnitStock,
  seedFiscalCustomer,
  seedFiscalProduct,
  seedFiscalSale,
  seedFiscalUnit,
} from '../helpers/fiscal'
import { seedService } from '../helpers/session'

const FISCAL_ORG = {
  unitCount: 1,
  memberOperationCount: 1,
  memberOperationOperationalStatus: 'operational',
  hasBusinessHours: true,
  slotMinutes: 30,
} as const

test.describe('NF-e e NFS-e pela tela contra a SEFAZ e a Sefin fakes (#407)', () => {
  test.describe.configure({ timeout: 120_000 })
  test.use({ orgInput: FISCAL_ORG })

  test('NF-e autorizada recebe carta de correção e devolução parcial que volta ao estoque', async ({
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
    const customerId = await seedFiscalCustomer({
      orgId: org.orgId,
      ownerEmail: org.email,
      ownerPassword: org.password,
      legalName: 'Construtora Cliente E2E',
    })
    const productId = await seedFiscalProduct(org.orgId, unitId, {
      name: 'Cano PVC 25mm',
      priceCents: 2500,
      stock: 8,
    })
    const orderId = await seedFiscalSale({
      orgId: org.orgId,
      unitId,
      attributedUserId: org.uid,
      customerId,
      lines: [
        {
          kind: 'product',
          refId: productId,
          name: 'Cano PVC 25mm',
          quantity: 2,
          unitPriceCents: 2500,
        },
      ],
    })

    await authedPage.goto(`/orders/${orderId}`)
    const nfe = authedPage.getByRole('region', { name: 'NF-e', exact: true })
    await expect(nfe.getByRole('button', { name: 'Emitir NF-e' })).toBeEnabled()
    await nfe.getByRole('button', { name: 'Emitir NF-e' }).click()
    await expect(authedPage.getByText('NF-e autorizada')).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(nfe.getByText('Venda · Construtora Cliente E2E')).toBeVisible()
    await expect(nfe.getByText('Autorizada', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(nfe.getByText('1 · série 1 · homologação')).toBeVisible()
    await expect(authedPage.getByRole('region', { name: 'Nota fiscal', exact: true })).toHaveCount(
      0,
    )

    await nfe.getByRole('button', { name: 'Carta de correção' }).click()
    const correction = authedPage.getByRole('alertdialog', { name: 'Enviar carta de correção?' })
    await correction.getByLabel('Correção').fill('Referencia de entrega: portao lateral')
    await correction.getByRole('button', { name: 'Enviar CC-e' }).click()
    await expect(authedPage.getByText('Carta de correção registrada')).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(nfe.getByText('1. Referencia de entrega: portao lateral')).toBeVisible(
      SEFAZ_ROUNDTRIP,
    )

    await nfe.getByRole('button', { name: 'Devolução' }).click()
    const devolution = authedPage.getByRole('alertdialog', { name: 'Emitir NF-e de devolução?' })
    await devolution.getByLabel(/Cano PVC 25mm/).fill('1')
    await devolution.getByRole('button', { name: 'Emitir devolução' }).click()
    await expect(authedPage.getByText('NF-e de devolução autorizada')).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(nfe.getByText('Devolução · Construtora Cliente E2E')).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(nfe.getByText('Venda · Construtora Cliente E2E')).toBeVisible()

    await expect.poll(() => readUnitStock(org.orgId, productId, unitId)).toBe(9)
    expect((await readFiscalStatuses('nfe_documents', org.orgId, orderId)).sort()).toEqual([
      'authorized',
      'authorized',
    ])
  })

  test('venda com produto e serviço emite NFC-e e NFS-e de uma vez', async ({
    org,
    authedPage,
  }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
      nfse: true,
    })
    const productId = await seedFiscalProduct(org.orgId, unitId, {
      name: 'Torneira',
      priceCents: 6000,
      stock: 5,
    })
    const serviceId = await seedService(org.orgId, {
      name: 'Instalação',
      durationMinutes: 30,
      priceCents: 8000,
    })
    const orderId = await seedFiscalSale({
      orgId: org.orgId,
      unitId,
      attributedUserId: org.uid,
      lines: [
        { kind: 'product', refId: productId, name: 'Torneira', quantity: 1, unitPriceCents: 6000 },
        {
          kind: 'service',
          refId: serviceId,
          name: 'Instalação',
          quantity: 1,
          unitPriceCents: 8000,
        },
      ],
    })

    await authedPage.goto(`/orders/${orderId}`)
    const both = authedPage.getByRole('form', { name: 'Emitir as notas da comanda' })
    await both.getByRole('button', { name: 'Emitir NFC-e e NFS-e' }).click()

    const nfce = authedPage.getByRole('region', { name: 'Nota fiscal', exact: true })
    const nfse = authedPage.getByRole('region', { name: 'Nota fiscal de serviço' })
    await expect(nfce.getByText('Autorizada', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(nfse.getByText('Emitida', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)
    await expect(nfse.getByText('1 · série 1 · produção restrita')).toBeVisible()
    await expect(both).toHaveCount(0)
    expect(await readFiscalStatuses('fiscal_documents', org.orgId, orderId)).toEqual(['authorized'])
    expect(await readFiscalStatuses('nfse_documents', org.orgId, orderId)).toEqual(['issued'])
  })
})
