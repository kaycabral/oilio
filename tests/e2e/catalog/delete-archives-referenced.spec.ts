import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import { listItem, rowActionsTrigger } from '../helpers/list'
import { seedAppointment, seedCustomer, seedService } from '../helpers/session'

test.describe('Catálogo — excluir item com histórico', () => {
  test.use({ orgInput: { unitCount: 1, memberOperationCount: 1 } })

  test('serviço com agendamento antigo é arquivado ao excluir', async ({ org, authedPage }) => {
    const unitId = org.unitIds[0]!
    const name = `Corte Antigo ${Date.now()}`
    const serviceId = await seedService(org.orgId, { name, unitIds: [unitId] })
    const customerId = await seedCustomer(org.orgId, { name: 'Cliente Histórico' })
    await seedAppointment({
      orgId: org.orgId,
      unitId,
      memberOperationId: org.memberOperationIds[0]!,
      customerId,
      serviceId,
      startAt: '2026-01-10T13:00:00.000Z',
      endAt: '2026-01-10T13:30:00.000Z',
      status: 'completed',
    })

    await authedPage.goto('/catalog')
    const row = listItem(authedPage, new RegExp(name))
    await rowActionsTrigger(row).click()
    await authedPage.getByRole('menuitem', { name: 'Excluir' }).click()
    await authedPage.getByRole('alertdialog').getByRole('button', { name: 'Excluir' }).click()
    await expect(row).toBeHidden()
    await expect(authedPage.getByText(/agendamentos vinculados/)).toHaveCount(0)

    await expect
      .poll(async () => {
        const { data } = await adminDb()
          .from('catalog_items')
          .select('archived_at')
          .eq('id', serviceId)
          .single()
        return data?.archived_at ?? null
      })
      .not.toBeNull()
  })
})
