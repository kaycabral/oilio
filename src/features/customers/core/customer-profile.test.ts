import { EMPTY_ADDRESS } from '@/domain'
import { describe, expect, it } from 'vitest'

import { formatAddressLines, formatCustomerCpf, parseCustomerProfile } from './customer-profile'

const ADDRESS = {
  postalCode: '69000-000',
  state: 'am',
  city: ' Manaus ',
  neighborhood: 'Centro',
  street: 'Rua A',
  number: '10',
  complement: '',
}

describe('parseCustomerProfile', () => {
  it('normalizes e-mail, CPF and address', () => {
    expect(
      parseCustomerProfile({
        email: ' Maria@Gmail.com ',
        taxId: '529.982.247-25',
        address: ADDRESS,
      }),
    ).toEqual({
      ok: true,
      profile: {
        email: 'maria@gmail.com',
        taxId: '52998224725',
        address: {
          postalCode: '69000000',
          state: 'AM',
          city: 'Manaus',
          neighborhood: 'Centro',
          street: 'Rua A',
          number: '10',
          complement: null,
        },
      },
    })
  })

  it('treats empty fields as not informed', () => {
    expect(parseCustomerProfile({ email: '', taxId: '', address: EMPTY_ADDRESS })).toEqual({
      ok: true,
      profile: { email: null, taxId: null, address: null },
    })
  })

  it('refuses an invalid e-mail, CPF or CEP', () => {
    expect(parseCustomerProfile({ email: 'x', taxId: '', address: EMPTY_ADDRESS })).toEqual({
      ok: false,
      error: 'E-mail inválido',
    })
    expect(
      parseCustomerProfile({ email: '', taxId: '111.111.111-11', address: EMPTY_ADDRESS }),
    ).toEqual({ ok: false, error: 'CPF inválido' })
    expect(
      parseCustomerProfile({ email: '', taxId: '', address: { ...ADDRESS, postalCode: '123' } }),
    ).toEqual({ ok: false, error: 'CEP inválido' })
  })
})

describe('formatting', () => {
  it('formats the CPF', () => {
    expect(formatCustomerCpf('52998224725')).toBe('529.982.247-25')
    expect(formatCustomerCpf(null)).toBeNull()
  })

  it('formats the address in readable lines, skipping what is missing', () => {
    expect(
      formatAddressLines({
        postalCode: '69000000',
        state: 'AM',
        city: 'Manaus',
        neighborhood: 'Centro',
        street: 'Rua A',
        number: '10',
        complement: 'Casa 2',
      }),
    ).toEqual(['Rua A, 10 · Casa 2', 'Centro, Manaus - AM', 'CEP 69000-000'])
    expect(
      formatAddressLines({
        ...EMPTY_ADDRESS,
        city: 'Manaus',
        state: 'AM',
        number: null,
        complement: null,
      }),
    ).toEqual(['Manaus - AM'])
    expect(formatAddressLines(null)).toEqual([])
  })
})
