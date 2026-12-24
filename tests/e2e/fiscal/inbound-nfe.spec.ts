import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import {
  SEFAZ_ROUNDTRIP,
  elapseInboundWait,
  enableInboundNfe,
  flagInboundNfe,
  seedFiscalUnit,
} from '../helpers/fiscal'
import { expectNotFound } from '../helpers/not-found'

async function syncNow(page: Page) {
  await page.getByRole('button', { name: 'Sincronizar agora' }).click()
}

test.describe('Notas de compra contra a SEFAZ fake', () => {
  test.describe.configure({ timeout: 120_000 })
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

  test('sem o flag da empresa a página não existe', async ({ org, authedPage }) => {
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    await enableInboundNfe(org.orgId, org.unitIds[0]!, { autoCiencia: true })
    await expectNotFound(authedPage, '/catalog/purchases')
    await expect(authedPage.getByRole('heading', { name: 'Notas de compra' })).toHaveCount(0)
  })

  test('desligado por padrão: a página não consulta a SEFAZ', async ({ org, authedPage }) => {
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId: org.unitIds[0]!,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    await flagInboundNfe(org.orgId)
    await authedPage.goto('/catalog/purchases')
    await expect(authedPage.getByRole('heading', { name: 'Notas de compra' })).toBeVisible()
    await expect(
      authedPage.getByText('O download de notas de compra está desligado nesta unidade.'),
    ).toBeVisible()
    await expect(authedPage.getByRole('button', { name: 'Sincronizar agora' })).toHaveCount(0)
  })

  test('com a ciência automática suspensa as notas ficam baixando', async ({ org, authedPage }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    await flagInboundNfe(org.orgId)
    await enableInboundNfe(org.orgId, unitId, { autoCiencia: false })

    await authedPage.goto('/catalog/purchases')
    await syncNow(authedPage)
    const list = authedPage.getByRole('list', { name: 'Notas de compra' })
    await expect(list.getByText('Baixando XML', { exact: true })).toHaveCount(2, SEFAZ_ROUNDTRIP)
    await expect(list.getByRole('listitem').filter({ hasText: /503,40/ })).toBeVisible()
    await expect(authedPage.getByRole('button', { name: 'Sincronizar agora' })).toBeDisabled()
    await expect(authedPage.getByText(/Próxima consulta em/)).toBeVisible()

    await elapseInboundWait(org.orgId, unitId)
    await authedPage.reload()
    await syncNow(authedPage)
    await expect(authedPage.getByRole('button', { name: 'Sincronizar agora' })).toBeDisabled(
      SEFAZ_ROUNDTRIP,
    )
    await expect(list.getByText('Baixando XML', { exact: true })).toHaveCount(2)
    await expect(list.getByText('XML completo')).toHaveCount(0)
  })

  test('uma sincronização registra a ciência e já traz o XML com os itens', async ({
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
    await flagInboundNfe(org.orgId)
    await enableInboundNfe(org.orgId, unitId, { autoCiencia: true })

    await authedPage.goto('/catalog/purchases')
    await expect(
      authedPage.getByText(/registra automaticamente a ciência da operação/),
    ).toBeVisible()
    await syncNow(authedPage)
    const list = authedPage.getByRole('list', { name: 'Notas de compra' })
    await expect(list.getByText('XML completo')).toHaveCount(2, SEFAZ_ROUNDTRIP)
    const bigger = list
      .getByRole('listitem')
      .filter({ hasText: /503,40/ })
      .first()
    await bigger.getByRole('button', { name: 'Ver 2 itens' }).click()
    const items = bigger.getByRole('list', { name: 'Itens da nota' })
    await expect(items.getByText('OLEO MOTOR 5W30 SINTETICO 1L')).toBeVisible()
    await expect(items.getByText(/NCM 27101932 · GTIN 7891234567895/)).toBeVisible()
    await expect(items.getByText(/NCM 84212300 · Sem GTIN/)).toBeVisible()
  })
})
