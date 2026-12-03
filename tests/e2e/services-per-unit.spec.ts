import { expect, test } from './fixtures'
import { listItem } from './helpers/list'
import { setActiveUnitCookie } from './helpers/session'
import { ServicesPage } from './pages'

test.describe('Serviços — oferta + preço por unidade', () => {
  test.describe('empresa multi-unidade', () => {
    test.use({ orgInput: { unitCount: 2 } })

    test('/services/new cria o serviço só na unidade ativa', async ({
      context,
      org,
      authedPage,
      baseURL,
    }) => {
      await setActiveUnitCookie(context, org.unitIds[0]!, baseURL ?? undefined)
      const services = new ServicesPage(authedPage)
      await services.gotoNew()
      await authedPage.getByRole('textbox', { name: 'Nome' }).fill('Corte Masculino')
      await authedPage.getByRole('spinbutton', { name: 'Duração (min)' }).fill('30')
      await authedPage.getByRole('textbox', { name: 'Preço (R$)' }).fill('50,00')
      await expect(authedPage.getByRole('checkbox', { name: /Unidade 1/ })).toHaveCount(0)
      await expect(authedPage.getByRole('button', { name: /Exceções/ })).toHaveCount(0)

      await authedPage.getByRole('button', { name: 'Criar' }).click()
      await expect(authedPage).toHaveURL(/\/catalog$/)
      await expect(listItem(authedPage, 'Corte Masculino')).toBeVisible()

      await setActiveUnitCookie(context, org.unitIds[1]!, baseURL ?? undefined)
      await authedPage.goto('/catalog')
      await expect(authedPage.getByText('Corte Masculino', { exact: true })).toHaveCount(0)
    })
  })
})
