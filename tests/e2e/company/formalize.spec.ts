import { expect, test } from '../fixtures'
import { UnitsPage } from '../pages'

const CNPJ_DIGITS = '40148980000199'
const CNPJ_MASKED = '40.148.980/0001-99'

const LOOKUP_BODY = {
  profile: {
    taxId: CNPJ_DIGITS,
    isMei: false,
    taxRegime: 'simples_nacional',
    primaryActivity: {
      code: '6201501',
      description: 'Desenvolvimento de programas de computador sob encomenda',
    },
    secondaryActivities: [],
    companySize: 'micro',
    legalNature: 'Sociedade Empresária Limitada',
    registrationStatus: 'ATIVA',
    shareCapital: 1000,
    activityStartedAt: '2020-12-17',
  },
  legalName: 'CABRAL TECNOLOGIA LTDA',
  tradeName: 'CABRAL TECH',
}

test.describe('Formalização fiscal (brief 0048)', () => {
  test('@critical informal → CNPJ ATIVA → review → confirma → seção fiscal read-only', async ({
    org,
    authedPage,
  }) => {
    await authedPage.route('**/api/tax-id/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(LOOKUP_BODY),
      }),
    )

    await new UnitsPage(authedPage).gotoById(org.unitIds[0]!)

    await expect(authedPage.getByText('Formalizar unidade')).toBeVisible()

    const cnpjInput = authedPage.getByLabel('CNPJ', { exact: true })
    await cnpjInput.fill(CNPJ_DIGITS)
    await expect(cnpjInput).toHaveValue(CNPJ_MASKED)

    await authedPage.getByRole('button', { name: 'Consultar CNPJ' }).click()

    await expect(authedPage.getByText('Confira os dados da Receita')).toBeVisible()
    await expect(authedPage.getByText('CABRAL TECNOLOGIA LTDA')).toBeVisible()
    await expect(authedPage.getByText('CABRAL TECH')).toBeVisible()
    await expect(authedPage.getByText('Simples Nacional')).toBeVisible()

    await authedPage.getByRole('button', { name: 'Confirmar e formalizar' }).click()

    await expect(authedPage.getByText('Identidade fiscal')).toBeVisible()
    await expect(authedPage.getByRole('main').getByText('Unidade formalizada')).toBeVisible()
    await expect(authedPage.getByText(CNPJ_MASKED)).toBeVisible()
    await expect(authedPage.getByText('CABRAL TECNOLOGIA LTDA')).toBeVisible()
    await expect(authedPage.getByText('Formalizar unidade')).toHaveCount(0)
  })

  test('NFC-e já vem preenchida pelo regime e pelo endereço, com o checklist do que falta (#409)', async ({
    org,
    authedPage,
  }) => {
    await authedPage.route('**/api/tax-id/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(LOOKUP_BODY),
      }),
    )
    await new UnitsPage(authedPage).gotoById(org.unitIds[0]!)
    await authedPage.getByLabel('CNPJ', { exact: true }).fill(CNPJ_DIGITS)
    await authedPage.getByRole('button', { name: 'Consultar CNPJ' }).click()
    await authedPage.getByRole('button', { name: 'Confirmar e formalizar' }).click()
    await expect(authedPage.getByText('Identidade fiscal')).toBeVisible()

    await expect(authedPage.getByText('Para emitir, falta:')).toBeVisible()
    await expect(
      authedPage.getByRole('listitem').filter({ hasText: 'Certificado digital A1' }),
    ).toBeVisible()
    await expect(authedPage.getByText('CSC (código do QR Code da NFC-e)')).toBeVisible()

    await authedPage.getByRole('button', { name: 'Avançado: tributação e códigos' }).click()
    await expect(
      authedPage.getByText(/regime da empresa na Receita \(Simples Nacional\)/),
    ).toBeVisible()
    await expect(authedPage.locator('#nfce-city')).toHaveValue('3550308')
    await expect(authedPage.locator('#nfce-cfop')).toHaveValue('5102')
    await expect(authedPage.locator('#nfce-cst')).toHaveValue('49')
    await expect(authedPage.locator('#nfse-city')).toHaveValue('3550308')
  })

  test('@critical gate ATIVA: CNPJ não-ATIVA é recusado e a Unidade segue informal', async ({
    org,
    authedPage,
  }) => {
    await authedPage.route('**/api/tax-id/**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...LOOKUP_BODY,
          profile: { ...LOOKUP_BODY.profile, registrationStatus: 'BAIXADA' },
        }),
      }),
    )

    await new UnitsPage(authedPage).gotoById(org.unitIds[0]!)
    await authedPage.getByLabel('CNPJ', { exact: true }).fill(CNPJ_DIGITS)
    await authedPage.getByRole('button', { name: 'Consultar CNPJ' }).click()
    await authedPage.getByRole('button', { name: 'Confirmar e formalizar' }).click()

    await expect(authedPage.getByText(/situação cadastral ATIVA/i)).toBeVisible()
    await expect(authedPage.getByText('Identidade fiscal')).toHaveCount(0)
  })
})
