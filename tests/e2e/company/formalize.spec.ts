import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import { stubCompany } from '../helpers/lookup'
import { FiscalSettingsPage } from '../pages'

const CNPJ_DIGITS = '40148980000199'
const CNPJ_MASKED = '40.148.980/0001-99'

const LOOKUP_BODY = {
  cnpj: CNPJ_DIGITS,
  razao_social: 'CABRAL TECNOLOGIA LTDA',
  nome_fantasia: 'CABRAL TECH',
  descricao_situacao_cadastral: 'ATIVA',
  opcao_pelo_simples: true,
  opcao_pelo_mei: false,
  codigo_porte: 1,
  cnae_fiscal: 6201501,
  cnae_fiscal_descricao: 'Desenvolvimento de programas de computador sob encomenda',
  cnaes_secundarios: [],
  natureza_juridica: 'Sociedade Empresária Limitada',
  capital_social: 1000,
  data_inicio_atividade: '2020-12-17',
}

test.describe('Formalização fiscal (brief 0048)', () => {
  test('@critical informal → CNPJ ATIVA → review → confirma → seção fiscal read-only', async ({
    authedPage,
  }) => {
    await stubCompany(authedPage, LOOKUP_BODY)

    await new FiscalSettingsPage(authedPage).goto()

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
    await expect(authedPage.getByRole('dialog').getByText('Unidade formalizada')).toBeVisible()
    await expect(authedPage.getByText(CNPJ_MASKED)).toBeVisible()
    await expect(authedPage.getByText('CABRAL TECNOLOGIA LTDA')).toBeVisible()
    await expect(authedPage.getByText('Formalizar unidade')).toHaveCount(0)
  })

  test('NFC-e já vem preenchida pelo regime e pelo endereço, com o checklist do que falta (#409)', async ({
    authedPage,
  }) => {
    await stubCompany(authedPage, LOOKUP_BODY)
    const fiscal = new FiscalSettingsPage(authedPage)
    await fiscal.goto()
    await authedPage.getByLabel('CNPJ', { exact: true }).fill(CNPJ_DIGITS)
    await authedPage.getByRole('button', { name: 'Consultar CNPJ' }).click()
    await authedPage.getByRole('button', { name: 'Confirmar e formalizar' }).click()
    await expect(authedPage.getByText('Identidade fiscal')).toBeVisible()

    await expect(authedPage.getByText('Para emitir, falta', { exact: true })).toBeVisible()
    await expect(
      authedPage.getByRole('listitem').filter({ hasText: 'Certificado digital A1' }),
    ).toBeVisible()
    await expect(authedPage.getByText('CSC (código do QR Code da NFC-e)')).toBeVisible()

    await authedPage.getByRole('switch', { name: 'Emitir NFC-e nesta unidade' }).click()
    const nfce = fiscal.group('NFC-e (cupom fiscal)')
    await expect(nfce.getByLabel('Código IBGE do município')).toHaveCount(0)
    await expect(nfce.locator('input[name="cityIbgeCode"]')).toHaveValue('3550308')
    await expect(nfce.locator('input[name="defaultCfop"]')).toHaveValue('5102')
    await expect(nfce.locator('input[name="defaultPisCofinsCst"]')).toHaveValue('49')
    await expect(
      fiscal.group('NFS-e (nota de serviço)').locator('input[name="cityIbgeCode"]'),
    ).toHaveValue('3550308')
  })

  test('o checklist aponta a IE e o regime que a SEFAZ tem, quando divergem', async ({
    org,
    authedPage,
  }) => {
    await stubCompany(authedPage, LOOKUP_BODY)
    const unitId = org.unitIds[0]!
    await new FiscalSettingsPage(authedPage).goto()
    await authedPage.getByLabel('CNPJ', { exact: true }).fill(CNPJ_DIGITS)
    await authedPage.getByRole('button', { name: 'Consultar CNPJ' }).click()
    await authedPage.getByRole('button', { name: 'Confirmar e formalizar' }).click()
    await expect(authedPage.getByText('Identidade fiscal')).toBeVisible()

    const { error } = await adminDb()
      .from('unit_nfce_settings')
      .insert({
        org_id: org.orgId,
        unit_id: unitId,
        state_registration: '041000013',
        registry_check: {
          status: 'found',
          checkedAt: new Date().toISOString(),
          stateRegistration: '049999990',
          enabled: true,
          taxRegime: 'NORMAL - REGIME PERIODICO DE APURACAO',
          name: 'CABRAL TECNOLOGIA LTDA',
        },
      })
    expect(error).toBeNull()
    await authedPage.reload()

    const item = authedPage.getByRole('listitem').filter({ hasText: 'Cadastro na SEFAZ' })
    await expect(item).toContainText(
      'A SEFAZ tem a Inscrição Estadual 049999990, diferente da que está aqui.',
    )
    await expect(item).toContainText('mas na Receita é Simples Nacional')
  })

  test('@critical gate ATIVA: CNPJ não-ATIVA é recusado e a Unidade segue informal', async ({
    authedPage,
  }) => {
    await stubCompany(authedPage, { ...LOOKUP_BODY, descricao_situacao_cadastral: 'BAIXADA' })

    await new FiscalSettingsPage(authedPage).goto()
    await authedPage.getByLabel('CNPJ', { exact: true }).fill(CNPJ_DIGITS)
    await authedPage.getByRole('button', { name: 'Consultar CNPJ' }).click()
    await authedPage.getByRole('button', { name: 'Confirmar e formalizar' }).click()

    await expect(authedPage.getByText(/situação cadastral ATIVA/i)).toBeVisible()
    await expect(authedPage.getByText('Identidade fiscal')).toHaveCount(0)
  })
})
