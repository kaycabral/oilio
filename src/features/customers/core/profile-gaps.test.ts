import { describe, expect, it } from 'vitest'
import {
  countProfileGaps,
  filterByProfileGaps,
  parseProfileGaps,
  profileGaps,
  serializeProfileGaps,
  type ProfileData,
  type ProfileGap,
} from './profile-gaps'

const ADDRESS = {
  postalCode: '69005070',
  state: 'AM',
  city: 'Manaus',
  neighborhood: 'Centro',
  street: 'Rua A',
  number: '1',
  complement: null,
}

const COMPLETE: ProfileData = {
  mobile: '+5592999990000',
  birthDate: '1990-05-10',
  email: 'ana@example.com',
  taxIdentity: { kind: 'individual', taxId: '52998224725' },
  address: ADDRESS,
  anonymized: false,
}

describe('profileGaps', () => {
  it('finds no gap on a complete profile', () => {
    expect(profileGaps(COMPLETE)).toEqual([])
  })

  it('lists every missing field in a fixed order', () => {
    expect(
      profileGaps({
        mobile: '',
        birthDate: null,
        email: '  ',
        taxIdentity: null,
        address: null,
        anonymized: false,
      }),
    ).toEqual(['taxId', 'mobile', 'address', 'email', 'birthDate'])
  })

  it('treats a blank tax id and a partial address as missing', () => {
    expect(
      profileGaps({
        ...COMPLETE,
        taxIdentity: { kind: 'individual', taxId: ' ' },
        address: { ...ADDRESS, city: '' },
      }),
    ).toEqual(['taxId', 'address'])
  })

  it('treats malformed json as missing', () => {
    expect(profileGaps({ ...COMPLETE, taxIdentity: 'x', address: 42 })).toEqual([
      'taxId',
      'address',
    ])
  })

  it('never flags anonymized people', () => {
    expect(
      profileGaps({
        mobile: null,
        birthDate: null,
        email: null,
        taxIdentity: null,
        address: null,
        anonymized: true,
      }),
    ).toEqual([])
  })
})

describe('parseProfileGaps / serializeProfileGaps', () => {
  it('keeps only known gaps in canonical order', () => {
    expect(parseProfileGaps('email, taxId,bogus,email')).toEqual(['taxId', 'email'])
  })

  it('reads an absent param as no filter', () => {
    expect(parseProfileGaps(undefined)).toEqual([])
    expect(parseProfileGaps('')).toEqual([])
  })

  it('serializes canonically and drops the param when empty', () => {
    expect(serializeProfileGaps(['birthDate', 'mobile', 'nope'])).toBe('mobile,birthDate')
    expect(serializeProfileGaps([])).toBeNull()
  })
})

describe('filterByProfileGaps / countProfileGaps', () => {
  const rows: { id: string; gaps: ProfileGap[] }[] = [
    { id: 'a', gaps: ['taxId'] },
    { id: 'b', gaps: ['email', 'birthDate'] },
    { id: 'c', gaps: [] },
  ]
  const gapsOf = (r: { gaps: ProfileGap[] }) => r.gaps

  it('returns everyone without a filter', () => {
    expect(filterByProfileGaps(rows, gapsOf, []).map((r) => r.id)).toEqual(['a', 'b', 'c'])
  })

  it('keeps rows missing any picked field', () => {
    expect(filterByProfileGaps(rows, gapsOf, ['email']).map((r) => r.id)).toEqual(['b'])
    expect(filterByProfileGaps(rows, gapsOf, ['taxId', 'birthDate']).map((r) => r.id)).toEqual([
      'a',
      'b',
    ])
  })

  it('counts rows per gap', () => {
    expect(countProfileGaps(rows, gapsOf)).toEqual({
      taxId: 1,
      mobile: 0,
      address: 0,
      email: 1,
      birthDate: 1,
    })
  })
})
