import { must } from '@/shared/db/query'
import { expect, test } from '../fixtures'
import { adminDb } from '../helpers/admin-db'
import {
  SEFAZ_ROUNDTRIP,
  seedFiscalProduct,
  seedFiscalSale,
  seedFiscalUnit,
} from '../helpers/fiscal'
import {
  assignCustomRole,
  seedAuthUser,
  seedMembershipFor,
  signInAndAttachSession,
} from '../helpers/session'
import { FiscalSettingsPage } from '../pages'

const FISCAL_ORG = {
  unitCount: 1,
  memberOperationCount: 1,
  memberOperationOperationalStatus: 'operational',
  hasBusinessHours: true,
  slotMinutes: 30,
} as const

test.describe('Configuração fiscal da unidade e permissões (#407)', () => {
  test.describe.configure({ timeout: 120_000 })
  test.use({ orgInput: FISCAL_ORG })

  test('o dono configura a NFC-e da unidade pela tela', async ({ org, authedPage }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    must(
      await adminDb()
        .from('unit_nfce_settings')
        .update({ enabled: false })
        .eq('org_id', org.orgId)
        .eq('unit_id', unitId),
    )

    const fiscal = new FiscalSettingsPage(authedPage)
    await fiscal.goto()
    const card = fiscal.group('NFC-e (cupom fiscal)')
    await expect(card.getByText('Desativada', { exact: true })).toBeVisible()
    await expect(card.getByLabel('Inscrição Estadual')).toBeHidden()
    await card.getByRole('switch', { name: 'Emitir NFC-e nesta unidade' }).click()
    await card.getByLabel('Inscrição Estadual').fill('053123450')
    await fiscal.expand(card, 'Tributação e códigos da nota')
    await card.getByLabel('Código IBGE do município').fill('1302603')
    await card.getByRole('button', { name: 'Salvar' }).click()
    await expect(authedPage.getByText('Configuração salva')).toBeVisible()
    await expect(card.getByText('Homologação', { exact: true })).toBeVisible()
  })

  test('só quem pode cobrar emite a NFC-e; sem gerir a equipe a configuração fica fechada', async ({
    org,
    browser,
  }) => {
    const unitId = org.unitIds[0]!
    await seedFiscalUnit({
      orgId: org.orgId,
      unitId,
      ownerEmail: org.email,
      ownerPassword: org.password,
    })
    const productId = await seedFiscalProduct(org.orgId, unitId, {
      name: 'Lâmpada LED',
      priceCents: 1500,
      stock: 10,
    })
    const orderId = await seedFiscalSale({
      orgId: org.orgId,
      unitId,
      attributedUserId: org.uid,
      lines: [
        {
          kind: 'product',
          refId: productId,
          name: 'Lâmpada LED',
          quantity: 2,
          unitPriceCents: 1500,
        },
      ],
    })
    const member = await seedAuthUser()
    const membershipId = await seedMembershipFor(org.orgId, member.uid, { role: 'receptionist' })
    must(await adminDb().from('users').update({ current_org_id: org.orgId }).eq('uid', member.uid))

    const context = await browser.newContext()
    const page = await context.newPage()
    await signInAndAttachSession(context, member.email, member.password)

    await page.goto(`/orders/${orderId}`)
    const panel = page.getByRole('region', { name: 'Nota fiscal', exact: true })
    await expect(panel).toBeVisible()
    await expect(panel.getByRole('button', { name: 'Emitir NFC-e' })).toHaveCount(0)

    await assignCustomRole(org.orgId, membershipId, {
      canCharge: true,
      canCreateAppointment: true,
      canManageCustomers: true,
    })
    await page.reload()
    await panel.getByRole('button', { name: 'Emitir NFC-e' }).click()
    await expect(panel.getByText('Autorizada', { exact: true })).toBeVisible(SEFAZ_ROUNDTRIP)

    await page.goto('/orders#settings/fiscal')
    await expect(page.getByRole('region', { name: 'Notas fiscais' })).toHaveCount(0)
    await context.close()
  })
})
