import { describe, expect, it } from 'vitest'

import { CAPABILITIES, type Capability, TIER_CAPABILITIES, hasCapability } from './capabilities'
import { TIERS, type Tier } from './tiers'

describe('billing capabilities', () => {
  it('Free only has recurring plans (capped by the free quota)', () => {
    expect([...TIER_CAPABILITIES.free]).toEqual(['plans.recurring'])
  })

  it('Pro unlocks every paid capability', () => {
    expect([...TIER_CAPABILITIES.pro].sort()).toEqual(
      [
        'commissions',
        'copilot.profit_goal',
        'plans.recurring',
        'reports.sales',
        'units.unlimited',
        'team.unlimited',
        'support.priority',
      ].sort(),
    )
  })

  it('Max has the same capabilities as Pro until its own features ship', () => {
    expect([...TIER_CAPABILITIES.max].sort()).toEqual([...TIER_CAPABILITIES.pro].sort())
  })

  it('does NOT expose "Em breve" roadmap items as capabilities (AC-04)', () => {
    const roadmap = ['charge.automatic', 'payment.split', 'reconciliation', 'reports.multiunit']
    for (const item of roadmap) {
      expect((CAPABILITIES as readonly string[]).includes(item)).toBe(false)
    }
  })

  describe('hasCapability — full 3 tiers × 6 capabilities matrix', () => {
    const expected: Record<Tier, Record<Capability, boolean>> = {
      free: {
        'plans.recurring': true,
        commissions: false,
        'copilot.profit_goal': false,
        'reports.sales': false,
        'units.unlimited': false,
        'team.unlimited': false,
        'support.priority': false,
      },
      pro: {
        'plans.recurring': true,
        commissions: true,
        'copilot.profit_goal': true,
        'reports.sales': true,
        'units.unlimited': true,
        'team.unlimited': true,
        'support.priority': true,
      },
      max: {
        'plans.recurring': true,
        commissions: true,
        'copilot.profit_goal': true,
        'reports.sales': true,
        'units.unlimited': true,
        'team.unlimited': true,
        'support.priority': true,
      },
    }

    for (const tier of TIERS) {
      for (const cap of CAPABILITIES) {
        it(`${tier} / ${cap} → ${expected[tier][cap]}`, () => {
          expect(hasCapability(tier, cap)).toBe(expected[tier][cap])
        })
      }
    }
  })
})
