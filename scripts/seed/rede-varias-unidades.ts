// A chain owned by Zé Owner (dev@cbrl.local) with eight units, so the unit
// switcher shows its search (more than five units), and one unit with a
// pending payment, so the red dot shows on the account button and in the list.

import {
  agendaFixed,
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

const ORG_ID = 'seed-org-rede'

const UNITS = [
  ['centro', 'Centro'],
  ['aldeota', 'Aldeota'],
  ['meireles', 'Meireles'],
  ['benfica', 'Benfica'],
  ['fatima', 'Fátima'],
  ['coco', 'Cocó'],
  ['papicu', 'Papicu'],
  ['varjota', 'Varjota'],
].map(([slug, name], i) => ({
  id: `seed-unit-rede-${slug}`,
  slug: `rede-${slug}`,
  name,
  mobile: `558599990000${i}`,
}))

const DUE_UNIT_ID = 'seed-unit-rede-coco'

export async function seedRedeVariasUnidades(): Promise<void> {
  await seedOrgWithOwner({
    org: buildOrg(ORG_ID, OWNER.uid, now, {
      name: 'Rede Corte Fino',
      slug: 'rede-corte-fino',
      vertical: 'barbershop',
    }),
    owner: OWNER,
    now,
  })

  for (const unit of UNITS) {
    await seedUnit(
      buildUnit(unit.id, ORG_ID, now, {
        name: unit.name,
        slug: unit.slug,
        address: buildAddress({ neighborhood: unit.name, city: 'Fortaleza', state: 'CE' }),
        agenda: agendaFixed(),
      }),
      OWNER.uid,
      { mobile: unit.mobile },
    )
  }

  await seedOrgBilling({
    orgId: ORG_ID,
    orgName: 'Rede Corte Fino',
    tier: 'pro',
    billingCycle: 'monthly',
    unitIds: UNITS.map((u) => u.id),
    dueUnitIds: [DUE_UNIT_ID],
    actorId: OWNER.uid,
    now,
  })
}
