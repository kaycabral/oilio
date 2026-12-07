// A SECOND business owned by Zé Owner (dev@cbrl.local), so the default dev
// login has more than one org and the account menu's switcher shows both
// levels: "Trocar negócio" (Barbearia do Zé ↔ Zé Tattoo Studio) and the units
// of the active one. Kept minimal (org, billing, two units): the Barbearia
// stays the rich demo.

import {
  agendaAppointment,
  buildAddress,
  buildOrg,
  buildUnit,
} from '@/shared/fixtures/seed-domain-builders'
import { seedOrgBilling, seedOrgWithOwner, seedUnit } from './org-base'
import { now } from './runtime'

const OWNER = {
  uid: 'seed-owner',
  displayName: 'Zé Owner',
  mobile: '5511999990000',
}

const ORG_ID = 'seed-org-tattoo'
const UNIT_PINHEIROS = 'seed-unit-tattoo-pinheiros'
const UNIT_VILA_MARIANA = 'seed-unit-tattoo-vila-mariana'

export async function seedZeSegundoNegocio(): Promise<void> {
  await seedOrgWithOwner({
    org: buildOrg(ORG_ID, OWNER.uid, now, {
      name: 'Zé Tattoo Studio',
      slug: 'ze-tattoo-studio',
      vertical: 'other',
    }),
    owner: OWNER,
    now,
  })

  await seedUnit(
    buildUnit(UNIT_PINHEIROS, ORG_ID, now, {
      name: 'Pinheiros',
      slug: 'tattoo-pinheiros',
      address: buildAddress({ neighborhood: 'Pinheiros', street: 'Rua Teodoro Sampaio' }),
      agenda: agendaAppointment(),
    }),
    OWNER.uid,
  )
  await seedUnit(
    buildUnit(UNIT_VILA_MARIANA, ORG_ID, now, {
      name: 'Vila Mariana',
      slug: 'tattoo-vila-mariana',
      address: buildAddress({ neighborhood: 'Vila Mariana', street: 'Rua Domingos de Morais' }),
      agenda: agendaAppointment(),
    }),
    OWNER.uid,
  )

  // A multi-unit org pays Pro for each unit (#240).
  await seedOrgBilling({
    orgId: ORG_ID,
    orgName: 'Zé Tattoo Studio',
    tier: 'pro',
    billingCycle: 'monthly',
    unitIds: [UNIT_PINHEIROS, UNIT_VILA_MARIANA],
    actorId: OWNER.uid,
    now,
  })
}
