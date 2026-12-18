import { roleDescription } from '@/domain'
import { formatBrazilPhone } from '@cbrl/br/phone'
import { expect, test } from '../fixtures'
import { seedInvite, uniqueWhatsapp } from '../helpers/session'
import { fillInvite, openInviteDialog, sendInviteButton, teamRow } from '../helpers/team'

test.describe('Equipe — hierarquia (#1087 AC-07)', { tag: '@critical' }, () => {
  test.describe('org com membros + convites', () => {
    test.use({ orgInput: { unitCount: 1, memberOperationCount: 3 } })

    test('Convidar no topo; membros e convites pendentes na mesma tabela', async ({
      org,
      authedPage,
    }) => {
      const pendingWhatsapp = uniqueWhatsapp()
      const pendingDisplay = formatBrazilPhone(pendingWhatsapp)
      await seedInvite({
        orgId: org.orgId,
        mobile: pendingWhatsapp,
        role: 'receptionist',
        invitedBy: org.uid,
      })

      await authedPage.goto('/orders#settings/team')
      await expect(
        authedPage.getByRole('dialog').getByRole('region', { name: 'Equipe' }),
      ).toBeVisible()

      const convidar = authedPage.getByRole('button', { name: 'Convidar', exact: true })
      await expect(convidar).toBeVisible()

      await expect(teamRow(authedPage, 'Profissional 1')).toBeVisible()
      await expect(teamRow(authedPage, pendingDisplay)).toContainText('Pendente')
    })

    test('o convite não afunda abaixo da lista de membros', async ({ authedPage }) => {
      await authedPage.goto('/orders#settings/team')

      const convidar = authedPage.getByRole('button', { name: 'Convidar', exact: true })
      const firstMember = teamRow(authedPage, 'Profissional 1')
      await expect(convidar).toBeVisible()
      await expect(firstMember).toBeVisible()

      const convidarBox = await convidar.boundingBox()
      const memberBox = await firstMember.boundingBox()
      expect(convidarBox).not.toBeNull()
      expect(memberBox).not.toBeNull()
      expect(convidarBox!.y).toBeLessThan(memberBox!.y)
    })

    test('criar convite pelo fluxo real (dialog → WhatsApp)', async ({ authedPage }) => {
      await authedPage.goto('/orders#settings/team')

      const dialog = await openInviteDialog(authedPage)
      await expect(sendInviteButton(dialog)).toBeDisabled()

      const mobile = uniqueWhatsapp()
      await fillInvite(dialog, {
        name: 'Convidado Teste',
        mobile: mobile.slice(2),
        role: 'Recepção',
      })

      const [waPopup] = await Promise.all([
        authedPage.context().waitForEvent('page'),
        sendInviteButton(dialog).click(),
      ])
      await expect
        .poll(() => waPopup.url(), { timeout: 15000 })
        .toContain(encodeURIComponent('/invites/'))
      expect(waPopup.url()).toContain('token')
      await waPopup.close()

      await expect(authedPage.getByText('Convite aberto no WhatsApp')).toBeVisible()
      await expect(dialog).toBeHidden()
      await expect(teamRow(authedPage, formatBrazilPhone(mobile))).toContainText('Pendente')
    })

    test('copiar link do convite (canal alternativo)', async ({ authedPage, context }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await authedPage.goto('/orders#settings/team')

      const dialog = await openInviteDialog(authedPage)
      const copy = dialog.getByRole('button', { name: 'Copiar link do convite' })
      await expect(copy).toBeDisabled()

      await fillInvite(dialog, {
        name: 'Convidado Link',
        mobile: uniqueWhatsapp().slice(2),
        role: 'Gerente',
      })
      await copy.click()

      await expect(authedPage.getByText('Link do convite copiado')).toBeVisible()
      await expect
        .poll(() => authedPage.evaluate(() => navigator.clipboard.readText()))
        .toMatch(/\/invites\/.*token=/)
    })

    test('modal de convite mostra a descrição de permissão de cada papel (refino C)', async ({
      authedPage,
    }) => {
      await authedPage.goto('/orders#settings/team')
      const dialog = await openInviteDialog(authedPage)

      for (const [label, role] of [
        ['Profissional', 'member_operator'],
        ['Recepção', 'receptionist'],
        ['Gerente', 'manager'],
      ] as const) {
        const radio = dialog.getByRole('radio', { name: new RegExp(`^${label}`) })
        await expect(radio).not.toBeChecked()
        await expect(dialog.getByText(roleDescription(role))).toBeVisible()
      }

      await dialog.getByRole('radio', { name: /^Gerente/ }).click()
      await expect(dialog.getByRole('radio', { name: /^Gerente/ })).toBeChecked()
    })
  })

  test.describe('baseline — só o owner (#17)', () => {
    test.use({ orgInput: { unitCount: 1, memberOperationCount: 0 } })

    test('render: abre com Convidar no topo e só o owner, sem convites', async ({ authedPage }) => {
      await authedPage.goto('/orders#settings/team')
      await expect(
        authedPage.getByRole('dialog').getByRole('region', { name: 'Equipe' }),
      ).toBeVisible()
      await expect(authedPage.getByRole('button', { name: 'Convidar', exact: true })).toBeVisible()

      await expect(teamRow(authedPage, '(você)')).toBeVisible()
      await expect(teamRow(authedPage, 'Pendente')).toHaveCount(0)
    })
  })
})
