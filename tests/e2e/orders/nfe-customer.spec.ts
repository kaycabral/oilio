import { must } from '@/shared/db/query'

import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import { stubCompany } from '../helpers/lookup'
import { seedClosedOrder, seedCustomer, uniqueWhatsapp } from '../helpers/session'

const CNPJ = '11444777000161'
const LEGAL_NAME = 'ACME COMERCIO DE FERRAGENS LTDA'

const LOOKUP_BODY = {
  cnpj: CNPJ,
  razao_social: LEGAL_NAME,
  nome_fantasia: '',
  cep: '69005070',
  uf: 'AM',
  municipio: 'MANAUS',
  bairro: 'CENTRO',
  logradouro: 'RUA DOS ANDRADAS',
  numero: '100',
  complemento: '',
  codigo_municipio_ibge: 1302603,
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
    await stubCompany(authedPage, LOOKUP_BODY)

    await authedPage.goto(`/orders/${orderId}`)
    const panel = authedPage.getByRole('region', { name: 'NF-e' })
    await expect(panel.getByRole('combobox')).toHaveText('Comprador Acme · cliente da venda')
    await expect(
      panel.getByText('Para emitir, faltam no cadastro de Comprador Acme: CPF ou CNPJ, Endereço.'),
    ).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Emitir NF-e' })).toBeDisabled()

    await panel.getByRole('button', { name: 'Completar dados' }).click()
    const dialog = authedPage.getByRole('dialog', { name: 'Dados fiscais de Comprador Acme' })
    await dialog.getByLabel('CPF ou CNPJ').fill(CNPJ)
    await expect(dialog.getByLabel('Razão social')).toHaveValue(LEGAL_NAME)
    await dialog.getByRole('button', { name: 'Salvar' }).click()
    await expect(dialog).toBeHidden()

    await expect(panel.getByText(/Para emitir, faltam/)).toBeHidden()
    await expect(panel.getByRole('button', { name: 'Emitir NF-e' })).toBeEnabled()
  })
})
