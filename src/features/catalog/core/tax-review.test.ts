import type { StRule } from '@/domain/utils/icms-st'
import { describe, expect, it } from 'vitest'
import {
  decisionChanges,
  formatCest,
  icmsChanges,
  OFF_ST_CHOICE,
  reviewCatalogTaxes,
  reviewGroups,
  summarizeTaxReview,
  taxApplySummary,
  taxReviewScope,
  type TaxReviewItem,
} from './tax-review'

const rule = (cest: string, prefixes: string[], description: string): StRule => ({
  uf: 'AM',
  segment: cest.slice(0, 2),
  cest,
  ncmPrefixes: prefixes,
  description,
  validFrom: '2023-01-01',
  validTo: null,
})

const rules = [rule('0500100', ['2523'], 'Cimento'), rule('1006200', ['7326'], 'Abraçadeiras')]

const item = (overrides: Partial<TaxReviewItem>): TaxReviewItem => ({
  id: 'i',
  code: '000001',
  name: 'Item',
  ncm: null,
  cest: null,
  fiscal: null,
  active: true,
  ...overrides,
})

describe('taxReviewScope', () => {
  it('needs a CSOSN regime and a state with a list', () => {
    expect(taxReviewScope({ state: ' am ', regime: 'simples_nacional' }, rules)).toEqual({
      ok: true,
      uf: 'AM',
    })
    expect(taxReviewScope({ state: 'AM', regime: 'mei' }, rules).ok).toBe(true)
    expect(taxReviewScope({ state: 'AM', regime: 'other' }, rules)).toMatchObject({ ok: false })
    expect(taxReviewScope({ state: 'AM', regime: null }, rules)).toMatchObject({ ok: false })
    expect(taxReviewScope({ state: 'SP', regime: 'simples_nacional' }, rules)).toEqual({
      ok: false,
      reason: 'Ainda não temos a lista de substituição tributária de SP.',
    })
    expect(taxReviewScope({ state: null, regime: 'simples_nacional' }, rules)).toEqual({
      ok: false,
      reason: 'Ainda não temos a lista de substituição tributária de sua UF.',
    })
  })
})

describe('reviewCatalogTaxes', () => {
  const rows = reviewCatalogTaxes(
    [
      item({ id: 'cim', name: 'Cimento 50kg', ncm: '25232910' }),
      item({
        id: 'ok',
        name: 'Cimento 25kg',
        ncm: '25232910',
        cest: '0500100',
        fiscal: { cfop: '5405', icms: { code: '500' } },
      }),
      item({ id: 'enx', name: 'Enxada', ncm: '82013000', fiscal: { cfop: '5405', origin: '1' } }),
      item({ id: 'tv', name: 'Suporte TV', ncm: '73269090' }),
    ],
    'AM',
    rules,
    '2026-12-24',
  )

  it('flags only what differs from the suggestion', () => {
    expect(rows.map((row) => [row.item.id, row.classification.status, row.changed])).toEqual([
      ['cim', 'st', true],
      ['ok', 'st', false],
      ['enx', 'normal', true],
      ['tv', 'review', false],
    ])
  })

  it('turns the changed rows into guarded changes', () => {
    expect(icmsChanges(rows)).toEqual([
      {
        id: 'cim',
        cfop: '5405',
        csosn: '500',
        cest: '0500100',
        expectedFiscal: null,
        expectedCest: null,
      },
      {
        id: 'enx',
        cfop: '5102',
        csosn: '102',
        cest: null,
        expectedFiscal: { cfop: '5405', origin: '1' },
        expectedCest: null,
      },
    ])
  })

  it('counts by status', () => {
    expect(summarizeTaxReview(rows)).toEqual({ st: 2, normal: 1, review: 1, changes: 2 })
  })
})

describe('formatting', () => {
  it('formats a CEST', () => {
    expect(formatCest('0500100')).toBe('05.001.00')
    expect(formatCest(null)).toBe('—')
    expect(formatCest('123')).toBe('123')
  })

  it('summarizes an apply', () => {
    expect(taxApplySummary(0, 0)).toBe('Nada a alterar: a tributação já segue a sugestão.')
    expect(taxApplySummary(1, 1)).toBe('1 produto atualizado.')
    expect(taxApplySummary(3, 5)).toBe(
      '3 produtos atualizados. 2 mudaram desde a revisão e ficaram como estavam.',
    )
  })
})

describe('review decisions', () => {
  const ambiguous = [rule('1000100', ['7318'], 'Parafusos'), rule('1000200', ['7318'], 'Porcas')]
  const rows = reviewCatalogTaxes(
    [
      item({ id: 'a', name: 'Item A', ncm: '73181500' }),
      item({ id: 'b', name: 'Item B', ncm: '73181500', cest: '2800100', fiscal: { cfop: '5102' } }),
      item({ id: 'c', name: 'Cimento', ncm: '25232910' }),
      item({ id: 'd', name: 'Item D', ncm: '73181600' }),
    ],
    'AM',
    [...ambiguous, ...rules],
    '2026-12-24',
  )

  it('groups the review rows by NCM and reason', () => {
    const groups = reviewGroups(rows)
    expect(groups.map((group) => [group.ncm, group.rows.map((row) => row.item.id)])).toEqual([
      ['73181500', ['a', 'b']],
      ['73181600', ['d']],
    ])
    expect(groups[0]?.candidates.map((candidate) => candidate.cest)).toEqual(['1000100', '1000200'])
  })

  it('applies a listed CEST to the whole group as ST', () => {
    const [group] = reviewGroups(rows)
    expect(decisionChanges(group!, '1000200')).toEqual([
      {
        id: 'a',
        cfop: '5405',
        csosn: '500',
        cest: '1000200',
        expectedFiscal: null,
        expectedCest: null,
      },
      {
        id: 'b',
        cfop: '5405',
        csosn: '500',
        cest: '1000200',
        expectedFiscal: { cfop: '5102' },
        expectedCest: '2800100',
      },
    ])
  })

  it('takes the group off ST keeping each CEST', () => {
    const [group] = reviewGroups(rows)
    expect(decisionChanges(group!, OFF_ST_CHOICE)).toMatchObject([
      { id: 'a', cfop: '5102', csosn: '102', cest: null },
      { id: 'b', cfop: '5102', csosn: '102', cest: '2800100' },
    ])
  })

  it('refuses a CEST that is not a candidate', () => {
    const [group] = reviewGroups(rows)
    expect(decisionChanges(group!, '0500100')).toBe('Escolha um CEST da lista ou "fora da ST".')
  })
})
