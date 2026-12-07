import { describe, expect, it } from 'vitest'

import { type CashBarberCustomer, normalizeCashBarberCustomer } from './cashbarber-customer'

const TODAY = new Date(2026, 11, 7)

function raw(overrides: Partial<CashBarberCustomer> = {}): CashBarberCustomer {
  return {
    id: 10,
    cli_name: '  Maria   da Silva ',
    cli_cpf: '529.982.247-25',
    email: ' Maria@Gmail.COM ',
    cli_telefone: '(92) 99123-4567',
    cli_data_nascimento: '1990-05-01',
    cli_cep: '69000-000',
    cli_logradouro: 'Rua A',
    cli_numero: '10',
    cli_complemento: null,
    cli_bairro: 'Centro',
    cli_cidade: 'Manaus',
    cli_estado: 'am',
    ...overrides,
  }
}

describe('normalizeCashBarberCustomer', () => {
  it('normalizes every field to the Oilio standard', () => {
    expect(normalizeCashBarberCustomer(raw(), TODAY)).toEqual({
      ok: true,
      customer: {
        externalId: '10',
        name: 'Maria da Silva',
        mobile: '5592991234567',
        email: 'maria@gmail.com',
        birthDate: '1990-05-01',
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

  it('skips customers without a usable name', () => {
    expect(normalizeCashBarberCustomer(raw({ cli_name: ' ' }), TODAY)).toEqual({
      ok: false,
      externalId: '10',
      reason: 'no_name',
    })
  })

  it('skips placeholder customers', () => {
    expect(normalizeCashBarberCustomer(raw({ cli_name: 'Cliente Avulso' }), TODAY)).toMatchObject({
      ok: false,
      reason: 'placeholder',
    })
  })

  it('drops values that are not real data', () => {
    const result = normalizeCashBarberCustomer(
      raw({
        cli_telefone: '(99) 99999-9999',
        email: 'not-an-email',
        cli_data_nascimento: '2000-01-01',
        cli_cpf: '111.111.111-11',
        cli_cep: null,
        cli_logradouro: null,
        cli_cidade: null,
      }),
      TODAY,
    )
    expect(result).toMatchObject({
      ok: true,
      customer: { mobile: null, email: null, birthDate: null, taxId: null, address: null },
    })
  })

  it('keeps no WhatsApp when the number lacks the ninth digit', () => {
    expect(
      normalizeCashBarberCustomer(raw({ cli_telefone: '(92) 9123-4567' }), TODAY),
    ).toMatchObject({ ok: true, customer: { mobile: null } })
  })
})
