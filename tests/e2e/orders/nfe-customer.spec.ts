import { must } from '@/shared/db/query'

import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import { seedClosedOrder, seedCustomer, uniqueWhatsapp } from '../helpers/session'

const LOOKUP_BODY = {
  profile: { taxId: '11444777000161' },
  legalName: 'ACME COMERCIO DE FERRAGENS LTDA',
  tradeName: null,
  address: {
    postalCode: '69005070',
    state: 'AM',
    city: 'MANAUS',
    neighborhood: 'CENTRO',
    street: 'RUA DOS ANDRADAS',
    number: '100',
    complement: null,
    cityIbgeCode: '1302603',
  },
}

test.describe('NF-e para um cliente (#405)', () => {
  test('pede só o que falta no cadastro do cliente da venda e libera a emissão', async ({
    org,
    authedPage,
  }) => {
    const unitId = org.unitIds[0] ?? ''
    const customerId = await seedCustomer(org.orgId, {
      name: 'Comprador Acme',
      mobile: uniqueWhatsapp(),
    })
    const orderId = await seedClosedOrder({
      orgId: org.orgId,
      unitId,
      customerId,
      attributedUserId: org.uid,
      totalCents: 3000,
    })
    must(
      await adminDb()
        .from('unit_nfe_settings')
        .insert({ org_id: org.orgId, unit_id: unitId, enabled: true }),
    )
    await authedPage.route('**/api/tax-id/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(LOOKUP_BODY),
      }),
    )

    await authedPage.goto(`/orders/${orderId}`)
    const panel = authedPage.getByRole('region', { name: 'NF-e' })
    await expect(panel.getByRole('combobox')).toHaveText('Comprador Acme · cliente da venda')
    await expect(
      panel.getByText('Para emitir, faltam no cadastro de Comprador Acme: CPF ou CNPJ, Endereço.'),
    ).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Emitir NF-e' })).toBeDisabled()

    await panel.getByRole('button', { name: 'Completar dados' }).click()
    const dialog = authedPage.getByRole('dialog', { name: 'Dados fiscais de Comprador Acme' })
    await dialog.getByLabel('CPF ou CNPJ').fill(LOOKUP_BODY.profile.taxId)
    await expect(dialog.getByLabel('Razão social')).toHaveValue(LOOKUP_BODY.legalName)
    await dialog.getByRole('button', { name: 'Salvar' }).click()
    await expect(dialog).toBeHidden()

    await expect(panel.getByText(/Para emitir, faltam/)).toBeHidden()
    await expect(panel.getByRole('button', { name: 'Emitir NF-e' })).toBeEnabled()
  })
})
