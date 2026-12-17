import type { NfceSettings } from '@/domain'
import { describe, expect, it } from 'vitest'

import {
  cityKey,
  ibgeCodeFor,
  isSimplesRegime,
  nfceChecklist,
  nfceFormDefaults,
  taxDefaultsFor,
} from './fiscal-setup'

const NOW = new Date('2026-12-16T12:00:00Z')

const SETTINGS: NfceSettings = {
  unitId: 'u',
  enabled: true,
  environment: 'homologation',
  stateRegistration: '041000013',
  cityIbgeCode: '1302603',
  series: 1,
  nextNumber: 1,
  cscId: '000001',
  certificateCnpj: '11222333000181',
  certificateNotAfter: '2027-06-01T00:00:00Z',
  defaultCfop: '5102',
  defaultCsosn: '102',
  defaultPisCofinsCst: '49',
  defaultIcmsCst: '00',
  defaultIcmsRate: 0,
  defaultPisRate: 0,
  defaultCofinsRate: 0,
  defaultIbsCbsCst: '000',
  defaultIbsCbsClassification: '000001',
  simplesIbsCbs: true,
  buyerIdThresholdCents: 0,
  scaleCodeLength: 5,
  scaleValue: 'price',
  offlineContingency: false,
}

describe('taxDefaultsFor', () => {
  it('fills the Simples Nacional and MEI defaults, with the IBS/CBS group on', () => {
    for (const regime of ['simples_nacional', 'mei'] as const) {
      expect(isSimplesRegime(regime)).toBe(true)
      expect(taxDefaultsFor(regime, 20)).toEqual({
        defaultCfop: '5102',
        defaultCsosn: '102',
        defaultIcmsCst: '00',
        defaultIbsCbsCst: '000',
        defaultIbsCbsClassification: '000001',
        defaultPisCofinsCst: '49',
        defaultIcmsRate: 0,
        defaultPisRate: 0,
        defaultCofinsRate: 0,
        simplesIbsCbs: true,
      })
    }
  })

  it('fills the normal regime with the state ICMS rate and presumed PIS/COFINS', () => {
    expect(isSimplesRegime('other')).toBe(false)
    expect(taxDefaultsFor('other', 20)).toMatchObject({
      defaultPisCofinsCst: '01',
      defaultIcmsCst: '00',
      defaultIcmsRate: 20,
      defaultPisRate: 0.65,
      defaultCofinsRate: 3,
      simplesIbsCbs: false,
    })
    expect(taxDefaultsFor('other', null).defaultIcmsRate).toBe(0)
  })
})

describe('ibgeCodeFor', () => {
  const cities = [
    { code: '1302603', name: 'Manaus' },
    { code: '1100015', name: "Alta Floresta D'Oeste" },
    { code: '9999991', name: 'Twin' },
    { code: '9999992', name: 'Twin' },
  ]

  it('finds the city ignoring accents, case and punctuation', () => {
    expect(cityKey('São Paulo')).toBe('saopaulo')
    expect(ibgeCodeFor(cities, 'MANAUS')).toBe('1302603')
    expect(ibgeCodeFor(cities, 'Alta Floresta d oeste')).toBe('1100015')
  })

  it('gives up on unknown or ambiguous names', () => {
    expect(ibgeCodeFor(cities, 'Atlantis')).toBeNull()
    expect(ibgeCodeFor(cities, 'Twin')).toBeNull()
  })
})

describe('nfceChecklist', () => {
  it('is all done for a configured unit', () => {
    expect(nfceChecklist(SETTINGS, NOW).every((item) => item.done)).toBe(true)
  })

  it('lists everything when nothing is configured', () => {
    expect(nfceChecklist(null, NOW).map((item) => [item.key, item.done])).toEqual([
      ['certificate', false],
      ['stateRegistration', false],
      ['csc', false],
      ['enabled', false],
    ])
  })

  it('flags an expired certificate', () => {
    const [certificate] = nfceChecklist(
      { ...SETTINGS, certificateNotAfter: '2026-01-01T00:00:00Z' },
      NOW,
    )
    expect(certificate).toMatchObject({ done: false, hint: 'O certificado venceu. Envie o novo.' })
  })
})

describe('nfceFormDefaults', () => {
  it('keeps what was saved', () => {
    expect(nfceFormDefaults(SETTINGS, 'other', 20).tax).toBe(SETTINGS)
  })

  it('derives from the regime and says where it came from', () => {
    const fresh = nfceFormDefaults(null, 'other', 20)
    expect(fresh.tax.defaultIcmsRate).toBe(20)
    expect(fresh.intro).toContain('regime normal')
    expect(nfceFormDefaults(null, null, null).intro).toContain('Simples Nacional')
  })
})
