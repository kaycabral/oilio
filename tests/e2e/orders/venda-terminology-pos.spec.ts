import type { Page } from '@playwright/test'
import { expect, test } from '../fixtures'
import { chooseOption } from '../helpers/select'
import { seedProduct, seedService } from '../helpers/session'

const sidebar = (page: Page) => page.locator('[data-sidebar="content"]')

test.describe('Venda — terminologia neutra + POS (brief 0030, #1058)', () => {
  test.use({
    orgInput: {
      unitCount: 1,
      memberOperationCount: 1,
      memberOperationOperationalStatus: 'operational',
    },
  })

  test('AC-09: nav e lista falam "Vendas"; detalhe fala "Venda"', async ({ authedPage }) => {
    await authedPage.goto('/orders')

    await expect(sidebar(authedPage).getByRole('link', { name: 'Vendas' })).toBeVisible()
    await expect(sidebar(authedPage).getByRole('link', { name: 'Comandas' })).toHaveCount(0)

    await expect(authedPage.getByText('Nenhuma venda registrada')).toBeVisible()
    await expect(authedPage.getByRole('heading', { name: 'Vendas' })).toBeHidden()

    await authedPage.getByRole('link', { name: 'Nova venda' }).click()
    await expect(authedPage).toHaveURL(/\/orders\/new$/)
    await expect(authedPage.getByRole('dialog', { name: 'Venda avulsa' })).toBeVisible()
    await expect(authedPage.getByRole('button', { name: 'Salvar' })).toBeVisible()
    await expect(authedPage.getByRole('button', { name: 'Cancelar venda' })).toHaveCount(0)
    await expect(authedPage.getByText(/Comanda/)).toHaveCount(0)
  })

  test('AC-10: busca rápida por nome OU código filtra o seletor do catálogo', async ({
    org,
    authedPage,
  }) => {
    await seedProduct(org.orgId, { name: 'Cimento CP-II', priceCents: 3000, sku: 'CIM-01' })
    await seedProduct(org.orgId, { name: 'Areia média', priceCents: 1500, sku: 'ARE-02' })

    await authedPage.goto('/orders')
    await authedPage.getByRole('link', { name: 'Nova venda' }).click()
    await expect(authedPage).toHaveURL(/\/orders\/new$/)

    const picker = authedPage.getByRole('combobox', { name: 'Item do catálogo' })
    const option = (name: string) => authedPage.getByRole('option', { name: new RegExp(name) })
    async function optionCount(query: string, name: string): Promise<number> {
      await picker.click()
      await authedPage.getByPlaceholder('Nome ou código').fill(query)
      const n = await option(name).count()
      await authedPage.keyboard.press('Escape')
      return n
    }

    expect(await optionCount('', 'Cimento CP-II')).toBe(1)
    expect(await optionCount('', 'Areia média')).toBe(1)

    expect(await optionCount('areia', 'Areia média')).toBe(1)
    expect(await optionCount('areia', 'Cimento CP-II')).toBe(0)

    expect(await optionCount('CIM', 'Cimento CP-II')).toBe(1)
    expect(await optionCount('CIM', 'Areia média')).toBe(0)
  })

  test('AC-10: steppers ajustam a quantidade da linha adicionada', async ({ org, authedPage }) => {
    await seedProduct(org.orgId, { name: 'Parafuso', priceCents: 1000, sku: 'PAR-01' })

    await authedPage.goto('/orders')
    await authedPage.getByRole('link', { name: 'Nova venda' }).click()
    await expect(authedPage).toHaveURL(/\/orders\/new$/)

    await chooseOption(authedPage, 'Item do catálogo', 'Parafuso')

    const qty = authedPage.getByRole('spinbutton', { name: 'Quantidade' })
    await expect(qty).toHaveValue('1')
    await authedPage.getByRole('button', { name: 'Aumentar quantidade' }).click()
    await authedPage.getByRole('button', { name: 'Aumentar quantidade' }).click()
    await expect(qty).toHaveValue('3')

    await authedPage.getByRole('button', { name: 'Adicionar item' }).click()

    await expect(authedPage.getByText('Parafuso', { exact: true })).toBeVisible()
    await expect(authedPage.getByText(/3 × R\$\s*10,00/)).toBeVisible()
    await expect(authedPage.getByText('R$ 30,00').first()).toBeVisible()
  })

  test('AC-10: serviço trava qty em 1 (steppers + input desabilitados)', async ({
    org,
    authedPage,
  }) => {
    await seedService(org.orgId, { name: 'Corte', durationMinutes: 30, priceCents: 5000 })

    await authedPage.goto('/orders')
    await authedPage.getByRole('link', { name: 'Nova venda' }).click()
    await expect(authedPage).toHaveURL(/\/orders\/new$/)

    const qty = authedPage.getByRole('spinbutton', { name: 'Quantidade' })
    const inc = authedPage.getByRole('button', { name: 'Aumentar quantidade' })

    await chooseOption(authedPage, 'Item do catálogo', 'Corte')

    await expect(qty).toBeDisabled()
    await expect(inc).toBeDisabled()
    await expect(qty).toHaveValue('1')
  })
})
