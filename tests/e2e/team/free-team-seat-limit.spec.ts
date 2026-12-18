import type { Locator } from '@playwright/test'
import { expect, test } from '../fixtures'
import { uniqueWhatsapp } from '../helpers/session'
import { fillInvite, openInviteDialog, sendInviteButton } from '../helpers/team'

async function submitInvite(dialog: Locator): Promise<void> {
  await fillInvite(dialog, {
    name: 'Convidado Teste',
    mobile: uniqueWhatsapp().slice(2),
    role: 'Recepção',
  })
  await sendInviteButton(dialog).click()
}

test.describe('Equipe — limite "você + 1" no plano Grátis (#1367)', { tag: '@critical' }, () => {
  test.use({ orgInput: { tier: 'free', memberOperationCount: 0 } })

  test('Free: 1º convite passa (você + 1), 2º é barrado com upgrade', async ({ authedPage }) => {
    await authedPage.goto('/orders#settings/team')

    const dialog = await openInviteDialog(authedPage)

    const [waPopup] = await Promise.all([
      authedPage.context().waitForEvent('page'),
      submitInvite(dialog),
    ])
    await expect
      .poll(() => waPopup.url(), { timeout: 15000 })
      .toContain(encodeURIComponent('/invites/'))
    await waPopup.close()
    await expect(authedPage.getByText('Convite aberto no WhatsApp')).toBeVisible()
    await expect(dialog).toBeHidden()

    await authedPage.reload()
    const dialog2 = await openInviteDialog(authedPage)
    await submitInvite(dialog2)

    await expect(
      dialog2.getByText(
        'O plano Grátis permite você + 1 membro. Faça upgrade para o Pro para adicionar mais.',
      ),
    ).toBeVisible()
  })
})
