import { describe, expect, it } from 'vitest'

import type { ImportedCustomer, NormalizedCustomer } from './cashbarber-customer'
import { attachAddresses, type ExistingCustomer, planCustomerImport } from './customer-import-plan'

function incoming(overrides: Partial<ImportedCustomer> = {}): NormalizedCustomer {
  return {
    ok: true,
    customer: {
      externalId: '1',
      name: 'Maria',
      mobile: '5592991234567',
      email: 'maria@gmail.com',
      birthDate: '1990-05-01',
      taxId: '52998224725',
      address: null,
      ...overrides,
    },
  }
}

function existing(overrides: Partial<ExistingCustomer> = {}): ExistingCustomer {
  return {
    customerId: 'c1',
    claimed: false,
    name: 'Maria S.',
    mobile: null,
    email: null,
    birthDate: null,
    taxId: null,
    hasAddress: false,
    externalId: null,
    ...overrides,
  }
}

describe('planCustomerImport', () => {
  it('creates a customer the org does not have', () => {
    const plan = planCustomerImport([incoming()], [])
    expect(plan.ops).toEqual([expect.objectContaining({ op: 'create', externalId: '1' })])
    expect(plan.summary).toMatchObject({ total: 1, create: 1, fill: 0, link: 0 })
  })

  it('matches by CPF, then WhatsApp, then e-mail and only fills the blanks', () => {
    const byTax = planCustomerImport([incoming()], [existing({ taxId: '52998224725' })])
    const byMobile = planCustomerImport([incoming()], [existing({ mobile: '5592991234567' })])
    const byEmail = planCustomerImport([incoming()], [existing({ email: 'maria@gmail.com' })])
    for (const plan of [byTax, byMobile, byEmail]) {
      expect(plan.ops).toEqual([expect.objectContaining({ op: 'fill', customerId: 'c1' })])
    }
  })

  it('only links a customer who manages their own profile', () => {
    const plan = planCustomerImport(
      [incoming()],
      [existing({ claimed: true, mobile: '5592991234567' })],
    )
    expect(plan.ops).toEqual([expect.objectContaining({ op: 'link', customerId: 'c1' })])
    expect(plan.summary.link).toBe(1)
  })

  it('leaves alone what was already imported and has nothing new', () => {
    const plan = planCustomerImport(
      [incoming()],
      [
        existing({
          externalId: '1',
          name: 'Maria',
          mobile: '5592991234567',
          email: 'maria@gmail.com',
          birthDate: '1990-05-01',
          taxId: '52998224725',
        }),
      ],
    )
    expect(plan.ops).toEqual([])
    expect(plan.summary.unchanged).toBe(1)
  })

  it('imports none of the customers that share a WhatsApp in the source', () => {
    const plan = planCustomerImport(
      [incoming(), incoming({ externalId: '2', taxId: null, email: null })],
      [],
    )
    expect(plan.ops).toEqual([])
    expect(plan.summary).toMatchObject({ create: 0, skipped: { shared_whatsapp: 2 } })
  })

  it('counts skipped customers by reason', () => {
    const plan = planCustomerImport(
      [
        { ok: false, externalId: '8', reason: 'no_whatsapp' },
        { ok: false, externalId: '9', reason: 'no_name' },
      ],
      [],
    )
    expect(plan.summary.skipped).toEqual({
      no_name: 1,
      no_whatsapp: 1,
      shared_whatsapp: 0,
      duplicate: 0,
    })
    expect(plan.ops).toEqual([])
  })

  it('creates only the first new customers that fit the limit and still completes the known ones', () => {
    const plan = planCustomerImport(
      [
        incoming({ externalId: '1', mobile: '5592990000001', taxId: null, email: null }),
        incoming({ externalId: '2', mobile: '5592990000002', taxId: null, email: null }),
        incoming({ externalId: '3', mobile: '5592990000003', taxId: null, email: null }),
        incoming({ externalId: '4', mobile: '5592990000004', taxId: null, email: null }),
      ],
      [existing({ mobile: '5592990000004' })],
      1,
    )
    expect(plan.ops.map((op) => [op.op, op.externalId])).toEqual([
      ['create', '1'],
      ['fill', '4'],
    ])
    expect(plan.summary).toMatchObject({ create: 1, fill: 1, overQuota: 2, createLimit: 1 })
  })

  it('has no limit by default', () => {
    expect(planCustomerImport([incoming()], []).summary).toMatchObject({
      overQuota: 0,
      createLimit: null,
    })
  })

  it('takes the address from the detail read afterwards', () => {
    const address = {
      postalCode: '69000000',
      state: 'AM',
      city: 'Manaus',
      neighborhood: 'Centro',
      street: 'Rua A',
      number: '10',
      complement: null,
    }
    const plan = attachAddresses(planCustomerImport([incoming()], []), [incoming({ address })])
    expect(plan.ops[0]?.address).toEqual(address)
  })
})
