import { EMPTY_ADDRESS } from '@/domain'
import { describe, expect, it } from 'vitest'

import {
  customerProfileFrom,
  EMPTY_CUSTOMER_PROFILE,
  formatCustomerTaxId,
  hasProfileInput,
  isCnpjTaxId,
  nfeMissingFields,
  parseCustomerProfile,
  readCustomerProfileForm,
  type CustomerProfile,
  type CustomerProfileInput,
} from './customer-profile'

const ADDRESS = {
  postalCode: '69000-000',
  state: 'am',
  city: ' Manaus ',
  neighborhood: 'Centro',
  street: 'Rua A',
  number: '10',
  complement: '',
}

const EMPTY_INPUT: CustomerProfileInput = {
  email: '',
  taxId: '',
  legalName: '',
  ieIndicator: '',
  stateRegistration: '',
  address: EMPTY_ADDRESS,
}

const COMPLETE: CustomerProfile = {
  email: null,
  taxId: '11444777000161',
  legalName: 'Acme Comércio Ltda',
  ieIndicator: 9,
  stateRegistration: null,
  address: {
    postalCode: '69000000',
    state: 'AM',
    city: 'Manaus',
    neighborhood: 'Centro',
    street: 'Rua A',
    number: null,
    complement: null,
    cityIbgeCode: '1302603',
  },
}

describe('parseCustomerProfile', () => {
  it('normalizes e-mail, CPF and address', () => {
    expect(
      parseCustomerProfile({
        ...EMPTY_INPUT,
        email: ' Maria@Gmail.com ',
        taxId: '529.982.247-25',
        legalName: 'ignored for a person',
        address: { ...ADDRESS, cityIbgeCode: '1302603' },
      }),
    ).toEqual({
      ok: true,
      profile: {
        email: 'maria@gmail.com',
        taxId: '52998224725',
        legalName: null,
        ieIndicator: 9,
        stateRegistration: null,
        address: {
          postalCode: '69000000',
          state: 'AM',
          city: 'Manaus',
          neighborhood: 'Centro',
          street: 'Rua A',
          number: '10',
          complement: null,
          cityIbgeCode: '1302603',
        },
      },
    })
  })

  it('treats empty fields as not informed', () => {
    expect(parseCustomerProfile(EMPTY_INPUT)).toEqual({
      ok: true,
      profile: EMPTY_CUSTOMER_PROFILE,
    })
  })

  it('reads a company with its legal name and state registration', () => {
    const parsed = parseCustomerProfile({
      ...EMPTY_INPUT,
      taxId: '11.444.777/0001-61',
      legalName: '  Acme   Comércio Ltda ',
      ieIndicator: '1',
      stateRegistration: '04.100.001-3',
      address: ADDRESS,
    })
    expect(parsed).toMatchObject({
      ok: true,
      profile: {
        taxId: '11444777000161',
        legalName: 'Acme Comércio Ltda',
        ieIndicator: 1,
        stateRegistration: '041000013',
      },
    })
  })

  it('drops the state registration of who is not an ICMS contributor', () => {
    expect(
      parseCustomerProfile({ ...EMPTY_INPUT, ieIndicator: '2', stateRegistration: '123' }),
    ).toMatchObject({ ok: true, profile: { ieIndicator: 2, stateRegistration: null } })
  })

  it.each([
    [{ email: 'x' }, 'E-mail inválido'],
    [{ taxId: '111.111.111-11' }, 'CPF ou CNPJ inválido'],
    [{ taxId: '123' }, 'CPF ou CNPJ inválido'],
    [{ taxId: '11444777000161' }, 'Informe a razão social da empresa'],
    [{ taxId: '11444777000161', legalName: 'A'.repeat(121) }, 'Razão social muito longa'],
    [{ ieIndicator: '5' }, 'Situação no ICMS inválida'],
    [{ address: { ...ADDRESS, postalCode: '123' } }, 'CEP inválido'],
    [{ ieIndicator: '1' }, 'Informe a Inscrição Estadual'],
    [
      { ieIndicator: '1', stateRegistration: '041000013' },
      'Informe o endereço para conferir a Inscrição Estadual',
    ],
    [
      { ieIndicator: '1', stateRegistration: '123', address: ADDRESS },
      'Inscrição Estadual inválida para AM',
    ],
  ])('refuses %j', (patch, error) => {
    expect(parseCustomerProfile({ ...EMPTY_INPUT, ...patch })).toEqual({ ok: false, error })
  })
})

describe('nfeMissingFields', () => {
  it('is empty for a complete company', () => {
    expect(nfeMissingFields('', COMPLETE)).toEqual([])
  })

  it('lists everything a customer without fiscal data lacks', () => {
    expect(nfeMissingFields('M', EMPTY_CUSTOMER_PROFILE)).toEqual([
      'CPF ou CNPJ',
      'Nome',
      'Endereço',
    ])
  })

  it('lists the missing pieces of the address and the ICMS data', () => {
    expect(
      nfeMissingFields('Maria', {
        ...COMPLETE,
        taxId: '52998224725',
        legalName: null,
        ieIndicator: 1,
        address: {
          ...EMPTY_ADDRESS,
          postalCode: '123',
        },
      }),
    ).toEqual(['CEP', 'Rua', 'Bairro', 'Cidade e UF', 'Inscrição Estadual'])
  })

  it('asks to check a city the IBGE table does not know', () => {
    const address = COMPLETE.address === null ? EMPTY_ADDRESS : COMPLETE.address
    expect(
      nfeMissingFields('', {
        ...COMPLETE,
        legalName: null,
        address: { ...address, cityIbgeCode: null },
      }),
    ).toEqual(['Razão social', 'Cidade (confira o nome: não foi encontrada no IBGE)'])
  })
})

describe('formatting', () => {
  it('formats CPF and CNPJ', () => {
    expect(formatCustomerTaxId('52998224725')).toBe('529.982.247-25')
    expect(formatCustomerTaxId('11444777000161')).toBe('11.444.777/0001-61')
    expect(formatCustomerTaxId(null)).toBeNull()
    expect(isCnpjTaxId(null)).toBe(false)
  })
})

describe('customerProfileFrom', () => {
  it('reads a stored company', () => {
    expect(
      customerProfileFrom({
        email: null,
        taxIdentity: {
          kind: 'company',
          taxId: '11444777000161',
          legalName: 'Acme',
          ieIndicator: 1,
          stateRegistration: '041000013',
        },
        address: null,
      }),
    ).toEqual({
      ...EMPTY_CUSTOMER_PROFILE,
      taxId: '11444777000161',
      legalName: 'Acme',
      ieIndicator: 1,
      stateRegistration: '041000013',
    })
  })

  it('reads a person stored before the ICMS data existed', () => {
    expect(
      customerProfileFrom({
        email: 'm@x.com',
        taxIdentity: { kind: 'individual', taxId: '52998224725' },
        address: null,
      }),
    ).toEqual({ ...EMPTY_CUSTOMER_PROFILE, email: 'm@x.com', taxId: '52998224725' })
    expect(customerProfileFrom({ email: null, taxIdentity: null, address: null })).toEqual(
      EMPTY_CUSTOMER_PROFILE,
    )
  })
})

describe('readCustomerProfileForm', () => {
  it('reads the fiscal fields of a form', () => {
    const data = new FormData()
    data.set('taxId', ' 11444777000161 ')
    data.set('legalName', 'Acme')
    data.set('ieIndicator', '9')
    data.set('cityIbgeCode', '1302603')
    const input = readCustomerProfileForm(data)
    expect(input).toMatchObject({
      taxId: '11444777000161',
      legalName: 'Acme',
      ieIndicator: '9',
      email: '',
      address: { cityIbgeCode: '1302603', street: '' },
    })
    expect(hasProfileInput(input)).toBe(true)
    expect(hasProfileInput(readCustomerProfileForm(new FormData()))).toBe(false)
  })
})
