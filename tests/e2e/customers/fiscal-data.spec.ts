import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import { rowAction } from '../helpers/list'
import { seedCustomer, uniqueWhatsapp } from '../helpers/session'

const CNPJ = '11444777000161'

const LOOKUP_BODY = {
  profile: { taxId: CNPJ },
  legalName: 'ACME COMERCIO DE FERRAGENS LTDA',
  tradeName: 'ACME',
  address: {
    postalCode: '69005070',
    state: 'AM',
    city: 'MANAUS',
    neighborhood: 'CENTRO',
    street: 'RUA DOS ANDRADAS',
    number: '100',
    complement: null,
    cityIbgeCode: null,
  },
}

test.describe('Cliente com dados fiscais (#405)', () => {
  test('o CNPJ preenche razão social e endereço, e o cadastro guarda o código IBGE', async ({
    org,
    authedPage,
  }) => {
    const customerId = await seedCustomer(org.orgId, {
      name: 'Compras Acme',
      mobile: uniqueWhatsapp(),
    })
    await authedPage.route('**/api/tax-id/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(LOOKUP_BODY),
      }),
    )

    await authedPage.goto('/customers')
    await rowAction(authedPage, /Compras Acme/, 'Editar')
    const dialog = authedPage.getByRole('dialog')
    await dialog.getByLabel('CPF ou CNPJ').fill(CNPJ)
    await expect(dialog.getByLabel('Razão social')).toHaveValue(LOOKUP_BODY.legalName)
    await expect(dialog.getByLabel('Logradouro')).toHaveValue('RUA DOS ANDRADAS')
    await dialog.getByRole('button', { name: 'Salvar' }).click()
    await expect(dialog).toBeHidden()

    const { data: customer } = await adminDb()
      .from('customers')
      .select('user_id')
      .eq('org_id', org.orgId)
      .eq('id', customerId)
      .single()
    const { data: user } = await adminDb()
      .from('users')
      .select('tax_identity, address')
      .eq('uid', customer?.user_id ?? '')
      .single()
    expect(user?.tax_identity).toMatchObject({
      kind: 'company',
      taxId: CNPJ,
      legalName: LOOKUP_BODY.legalName,
      ieIndicator: 9,
    })
    expect(user?.address).toMatchObject({ city: 'MANAUS', cityIbgeCode: '1302603' })

    await rowAction(authedPage, /Compras Acme/, 'Editar')
    await expect(authedPage.getByRole('dialog').getByLabel('CPF ou CNPJ')).toHaveValue(
      '11.444.777/0001-61',
    )
  })
})
