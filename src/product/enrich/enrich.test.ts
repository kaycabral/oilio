import { describe, expect, it } from 'vitest'
import { DEFAULT_SOURCES, enrichGtin, shouldReplaceName } from './enrich'
import { missing } from './html'
import type { Consensus, ObservationSource } from './types'

function fixed(id: string, name: string | null, group?: string): ObservationSource {
  return {
    id,
    weight: 1,
    ...(group === undefined ? {} : { group }),
    observe: (ean) =>
      Promise.resolve(
        name === null ? missing(id) : { ...missing(id), found: true, name: `${name} ${ean}` },
      ),
  }
}

const failing: ObservationSource = {
  id: 'down',
  weight: 1,
  observe: () => Promise.reject(new Error('429')),
}

describe('enrichGtin', () => {
  it('asks the sources with the EAN, skipping a satisfied group', async () => {
    const result = await enrichGtin('07898923820347', () => Promise.resolve(null), [
      fixed('a1', null, 'agile'),
      fixed('a2', 'Sifão', 'agile'),
      fixed('a3', 'Outro', 'agile'),
      failing,
      fixed('go', 'Sifão'),
    ])
    expect(result.observations.map((o) => o.source)).toEqual(['a1', 'a2', 'go'])
    expect(result.unavailable).toEqual(['down'])
    expect(result.consensus?.name).toBe('Sifão 7898923820347')
  })

  it('has default sources from every family', () => {
    expect(DEFAULT_SOURCES.map((source) => source.id.split(':')[0])).toEqual([
      'vtex',
      'vtex',
      'vtex',
      'agile',
      'agile',
      'agile',
      'go-upc',
    ])
  })

  it('uses the default sources when none are given', async () => {
    const result = await enrichGtin('07898923820347', () => Promise.resolve(null))
    expect(result.consensus).toBeNull()
    expect(result.unavailable).toEqual([])
  })
})

describe('shouldReplaceName', () => {
  const next: Consensus = {
    name: 'x',
    brand: null,
    ncm: null,
    category: null,
    photoUrl: null,
    score: 60,
    leftovers: [],
  }

  it('fills a missing product and upgrades only to a better score', () => {
    expect(shouldReplaceName(null, next)).toBe(true)
    expect(shouldReplaceName({ score: 40, source: 'external' }, next)).toBe(true)
    expect(shouldReplaceName({ score: 60, source: 'org-contributed' }, next)).toBe(false)
  })

  it('never replaces an official name', () => {
    expect(shouldReplaceName({ score: 0, source: 'official' }, next)).toBe(false)
  })
})
