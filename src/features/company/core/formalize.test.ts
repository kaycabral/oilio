import { describe, expect, it } from 'vitest'

import { parseFormalizationFromForm, sameStateAndCity } from './formalize'

const CNPJ = '40148980000199'

function profileFixture(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    taxId: CNPJ,
    isMei: false,
    taxRegime: 'simples_nacional',
    primaryActivity: { code: '6201501', description: 'Desenvolvimento de software' },
    secondaryActivities: [],
    companySize: 'micro',
    legalNature: 'Sociedade Empresária Limitada',
    registrationStatus: 'ATIVA',
    shareCapital: 1000,
    activityStartedAt: '2020-12-17',
    ...overrides,
  }
}

function formFor(
  fields: { taxId?: string; profile?: string; legalName?: string; tradeName?: string } = {},
): FormData {
  const fd = new FormData()
  fd.set('taxId', fields.taxId ?? '40.148.980/0001-99')
  fd.set('profile', fields.profile ?? JSON.stringify(profileFixture()))
  fd.set('legalName', fields.legalName ?? 'CABRAL TECNOLOGIA LTDA')
  if (fields.tradeName !== undefined) fd.set('tradeName', fields.tradeName)
  return fd
}

describe('parseFormalizationFromForm (brief 0048)', () => {
  it('parses a valid ATIVA formalization (masked CNPJ normalized)', () => {
    const result = parseFormalizationFromForm(formFor({ tradeName: 'CABRAL TECH' }))
    expect(typeof result).not.toBe('string')
    if (typeof result === 'string') throw new Error(result)
    expect(result.taxId).toBe(CNPJ)
    expect(result.companyProfile.taxId).toBe(CNPJ)
    expect(result.legalName).toBe('CABRAL TECNOLOGIA LTDA')
    expect(result.tradeName).toBe('CABRAL TECH')
  })

  it('treats an empty trade name as null', () => {
    const result = parseFormalizationFromForm(formFor({ tradeName: '' }))
    if (typeof result === 'string') throw new Error(result)
    expect(result.tradeName).toBeNull()
  })

  it('rejects an invalid CNPJ (not 14 digits)', () => {
    expect(parseFormalizationFromForm(formFor({ taxId: '123' }))).toBe('CNPJ inválido')
  })

  it('rejects when the profile field is missing', () => {
    const fd = formFor()
    fd.set('profile', '')
    expect(parseFormalizationFromForm(fd)).toBe('Consulte o CNPJ antes de confirmar')
  })

  it('rejects malformed profile JSON', () => {
    expect(parseFormalizationFromForm(formFor({ profile: '{not json' }))).toMatch(/inválidos/)
  })

  it('rejects a profile whose taxId disagrees with the submitted CNPJ', () => {
    const mismatched = JSON.stringify(profileFixture({ taxId: '11222333000181' }))
    expect(parseFormalizationFromForm(formFor({ profile: mismatched }))).toMatch(/inválidos/)
  })

  it('ATIVA gate: rejects a non-ATIVA registration status', () => {
    for (const status of ['BAIXADA', 'SUSPENSA', 'INAPTA']) {
      const profile = JSON.stringify(profileFixture({ registrationStatus: status }))
      expect(parseFormalizationFromForm(formFor({ profile }))).toMatch(/ATIVA/)
    }
  })

  it('rejects when the looked-up razão social is missing', () => {
    expect(parseFormalizationFromForm(formFor({ legalName: '' }))).toMatch(/Razão social/)
  })
})

describe('Receita address on formalization (#367)', () => {
  const address = {
    postalCode: '69005070',
    state: 'AM',
    city: 'MANAUS',
    neighborhood: 'CENTRO',
    street: 'RUA DOS ANDRADAS',
    number: '10',
    complement: null,
  }

  it('keeps the unit address unless the owner opts in', () => {
    const fd = formFor()
    fd.set('address', JSON.stringify(address))
    const result = parseFormalizationFromForm(fd)
    expect(typeof result !== 'string' && result.address).toBeNull()
  })

  it('carries the Receita address when the owner opts in', () => {
    const fd = formFor()
    fd.set('useReceitaAddress', 'on')
    fd.set('address', JSON.stringify(address))
    const result = parseFormalizationFromForm(fd)
    expect(typeof result !== 'string' && result.address).toEqual(address)
  })

  it('rejects a malformed Receita address', () => {
    const fd = formFor()
    fd.set('useReceitaAddress', 'on')
    fd.set('address', '{')
    expect(parseFormalizationFromForm(fd)).toBe('Endereço da Receita inválido. Consulte novamente.')
    fd.set('address', JSON.stringify({ state: 'AM' }))
    expect(parseFormalizationFromForm(fd)).toBe('Endereço da Receita inválido. Consulte novamente.')
  })

  it('compares state and city ignoring case and accents', () => {
    expect(sameStateAndCity(address, { ...address, state: 'am', city: 'Manaus' })).toBe(true)
    expect(
      sameStateAndCity({ ...address, city: 'SÃO PAULO' }, { ...address, city: 'Sao Paulo' }),
    ).toBe(true)
    expect(sameStateAndCity(address, { ...address, state: 'SP' })).toBe(false)
  })
})
