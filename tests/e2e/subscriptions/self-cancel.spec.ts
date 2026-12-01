import { expect, test } from '../fixtures'
import { rowRef } from '../helpers/admin-db'
import { pgReadProjection, seedCustomer, seedSubscription } from '../helpers/session'

async function cancelAtPeriodEnd(orgId: string, subscriptionId: string): Promise<unknown> {
  const row = await pgReadProjection('subscriptions', rowRef(orgId, subscriptionId))
  return row?.cancel_at_period_end
}

test.describe('/me/subscriptions — customer self-cancel (#651)', { tag: '@critical' }, () => {
  test('AC-11/12: customer cancela mid-cycle → cancelAtPeriodEnd', async ({ org, authedPage }) => {
    const customerId = await seedCustomer(org.orgId, {
      name: 'Cliente Self',
      email: org.email,
      userId: org.uid,
    })
    const subscriptionId = await seedSubscription(org.orgId, customerId, {
      planName: 'Mensal Self',
      priceCents: 7000,
    })

    await authedPage.goto('/me/subscriptions')

    await expect(authedPage.getByText(/Mensal Self/)).toBeVisible()
    const cancelBtn = authedPage.getByRole('button', { name: /Cancelar assinatura/ })
    await expect(cancelBtn).toBeVisible()

    await cancelBtn.click()

    await expect(
      authedPage.getByText(/Cancelamento solicitado.*encerra ao fim do ciclo/),
    ).toBeVisible()

    await expect.poll(() => cancelAtPeriodEnd(org.orgId, subscriptionId)).toBe(true)
  })
})
