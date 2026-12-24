import type { NfceSettings, TaxRegime } from '@/domain'
import { describe, expect, it } from 'vitest'

import {
  cityKey,
  ibgeCodeFor,
  isSimplesRegime,
  nfceChecklist,
  nfceFormDefaults,
  registryCheckDue,
  registryCheckedOn,
  registryMessage,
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
  autoIssue: false,
  registryCheck: null,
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
      ['productsNcm', true],
      ['enabled', false],
    ])
  })

  it('points to the products missing an NCM', () => {
    const item = nfceChecklist(SETTINGS, NOW, null, 68).find((it) => it.key === 'productsNcm')
    expect(item).toMatchObject({
      done: false,
      hint: '68 produtos sem NCM não saem na nota. A contabilidade informa os códigos.',
      link: 'productsWithoutNcm',
    })
  })

  it('flags an expired certificate', () => {
    const [certificate] = nfceChecklist(
      { ...SETTINGS, certificateNotAfter: '2026-01-01T00:00:00Z' },
      NOW,
    )
    expect(certificate).toMatchObject({ done: false, hint: 'O certificado venceu. Envie o novo.' })
  })
})

describe('registry check in the checklist', () => {
  const FOUND = {
    status: 'found',
    checkedAt: '2026-12-16T12:00:00Z',
    stateRegistration: '041000013',
    enabled: true,
    taxRegime: 'SIMPLES NACIONAL',
    name: 'ACME',
  } as const

  function registry(
    settings: Partial<NfceSettings>,
    regime: TaxRegime | null = 'simples_nacional',
  ) {
    return nfceChecklist({ ...SETTINGS, ...settings }, NOW, regime).find(
      (item) => item.key === 'registry',
    )
  }

  it('confirms the IE and regime the SEFAZ holds', () => {
    expect(registry({ registryCheck: FOUND })).toMatchObject({ done: true, hint: '' })
    expect(registry({ registryCheck: FOUND }, 'mei')?.done).toBe(true)
    expect(registry({ registryCheck: { ...FOUND, taxRegime: null } }, 'other')?.done).toBe(true)
  })

  it('flags an IE different from the one typed', () => {
    expect(registry({ registryCheck: { ...FOUND, stateRegistration: '049999990' } })).toMatchObject(
      {
        done: false,
        hint: 'A SEFAZ tem a Inscrição Estadual 049999990, diferente da que está aqui. Confira com a contabilidade.',
      },
    )
  })

  it('flags a registration that is not active', () => {
    expect(registry({ registryCheck: { ...FOUND, enabled: false } })?.hint).toBe(
      'A Inscrição Estadual 041000013 não está ativa na SEFAZ. Fale com a contabilidade antes de emitir.',
    )
  })

  it('flags a regime different from the Receita', () => {
    expect(registry({ registryCheck: FOUND }, 'other')).toMatchObject({
      done: false,
      hint: 'Na SEFAZ o regime é "SIMPLES NACIONAL", mas na Receita é regime normal. Confira com a contabilidade.',
    })
    expect(
      registry({ registryCheck: { ...FOUND, taxRegime: 'NORMAL - REGIME PERIÓDICO' } })?.done,
    ).toBe(false)
  })

  it('says when the CNPJ has no IE in the state', () => {
    expect(
      registry({ registryCheck: { status: 'not_found', checkedAt: '2026-12-16T12:00:00Z' } }),
    ).toMatchObject({ done: false, label: 'Cadastro na SEFAZ' })
  })

  it('keeps the IE manual when the SEFAZ could not be asked', () => {
    for (const status of ['unsupported', 'unavailable'] as const) {
      const items = nfceChecklist(
        { ...SETTINGS, stateRegistration: null, registryCheck: { status, checkedAt: 'x' } },
        NOW,
      )
      expect(items.find((item) => item.key === 'registry')).toBeUndefined()
      expect(items.find((item) => item.key === 'stateRegistration')?.hint).toContain(
        'Não deu para buscar na SEFAZ',
      )
    }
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

describe('registryMessage', () => {
  it('tells what the SEFAZ lookup did, in plain words', () => {
    expect(registryMessage('found')).toBe('Conferimos o cadastro da empresa na SEFAZ.')
    expect(registryMessage('not_found')).toContain('não achou')
    expect(registryMessage('unsupported')).toContain('à mão')
    expect(registryMessage('unavailable')).toContain('à mão')
    expect(registryMessage(undefined)).toBeNull()
  })
})

describe('registry refresh', () => {
  const at = (iso: string) => ({ status: 'not_found' as const, checkedAt: iso })

  it('is due when never checked, stale or unreadable', () => {
    expect(registryCheckDue(null, NOW)).toBe(true)
    expect(registryCheckDue(at('2026-12-09T12:00:00Z'), NOW)).toBe(true)
    expect(registryCheckDue(at('nope'), NOW)).toBe(true)
  })

  it('is not due within a week', () => {
    expect(registryCheckDue(at('2026-12-10T12:00:01Z'), NOW)).toBe(false)
  })

  it('shows the day of an answered check only', () => {
    expect(registryCheckedOn(at('2026-12-16T12:00:00Z'))).toBe('16/12')
    expect(registryCheckedOn(at('nope'))).toBeNull()
    expect(registryCheckedOn({ status: 'unavailable', checkedAt: NOW.toISOString() })).toBeNull()
    expect(registryCheckedOn(null)).toBeNull()
  })
})
