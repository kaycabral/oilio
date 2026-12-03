import { expect, test } from './fixtures'
import { fillCatalogName } from './helpers/forms'
import { rowAction } from './helpers/list'
import {
  revokeMemberOperationMembership,
  seedService,
  setActiveUnitCookie,
} from './helpers/session'
import { MemberOperationsPage, ServicesPage } from './pages'

test.describe('Vínculo Serviço ↔ Profissional', { tag: '@critical' }, () => {
  test.describe('do lado do Profissional', () => {
    test.use({ orgInput: { unitCount: 2, memberOperationCount: 1 } })

    test('detalhe do membro mostra apenas serviços da unidade do pro', async ({
      context,
      org,
      authedPage,
      baseURL,
    }) => {
      await seedService(org.orgId, { name: 'Corte', unitIds: [org.unitIds[0]!] })
      await seedService(org.orgId, { name: 'Manicure', unitIds: [org.unitIds[1]!] })

      await setActiveUnitCookie(context, org.unitIds[0]!, baseURL ?? undefined)

      const memberOperations = new MemberOperationsPage(authedPage)
      const dialog = await memberOperations.openMember('Profissional 1')
      await expect(dialog).toBeVisible()
      await memberOperations.multiSelect('Serviços').click()
      await expect(memberOperations.option('Corte')).toBeVisible()
      await expect(memberOperations.option('Manicure')).toBeVisible()
    })
  })

  test.describe('do lado do Serviço', () => {
    test.use({ orgInput: { unitCount: 1, memberOperationCount: 2 } })

    test('editar serviço salva campos e profissionais num único Salvar', async ({
      org,
      authedPage,
    }) => {
      const serviceId = await seedService(org.orgId, {
        name: 'Corte',
        unitIds: org.unitIds,
      })
      const services = new ServicesPage(authedPage)
      await services.gotoById(serviceId)
      await expect(services.professionalsSelect()).toHaveValue('Nenhum profissional')

      await services.toggleProfessionals('Profissional 1')
      await expect(services.saveButton()).toHaveCount(1)
      await services.saveButton().click()
      await authedPage.waitForURL(/\/catalog$/)

      await services.gotoById(serviceId)
      await expect(services.professionalsSelect()).toHaveValue('Profissional 1')
      await services.professionalsSelect().click()
      await expect(services.professionalOption('Profissional 1')).toBeChecked()
      await expect(services.professionalOption('Profissional 2')).not.toBeChecked()
    })

    test('criar serviço já vincula os profissionais escolhidos', async ({ authedPage }) => {
      const name = `Barba ${Date.now()}`
      const services = new ServicesPage(authedPage)
      await services.gotoNew()
      const dialog = authedPage.getByRole('dialog', { name: 'Novo item' })
      await expect(dialog).toBeVisible()
      await authedPage.locator('input[name="priceCents"]').fill('40,00')
      await fillCatalogName(authedPage, name)
      await services.toggleProfessionals('Profissional 2')
      await dialog.getByRole('button', { name: 'Criar' }).click()
      await expect(dialog).toBeHidden()
      await authedPage.waitForURL(/\/catalog$/)

      await rowAction(authedPage, new RegExp(name), 'Editar')
      await expect(services.professionalsSelect()).toHaveValue('Profissional 2')
    })

    test('membro removido não aparece entre os profissionais', async ({ org, authedPage }) => {
      await revokeMemberOperationMembership(org.orgId, org.memberOperationIds[1]!)
      const serviceId = await seedService(org.orgId, { name: 'Corte', unitIds: org.unitIds })
      const services = new ServicesPage(authedPage)
      await services.gotoById(serviceId)
      await services.professionalsSelect().click()
      await expect(services.professionalOption('Profissional 1')).toBeVisible()
      await expect(services.professionalOption('Profissional 2')).toHaveCount(0)
    })
  })
})
