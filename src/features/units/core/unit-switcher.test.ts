import { describe, expect, it } from 'vitest'
import { recentUnits, rememberUnit, searchUnits } from './unit-switcher'

const units = [
  { id: 'c', name: 'Cocó' },
  { id: 'a', name: 'Aldeota' },
  { id: 'm', name: 'Meireles' },
  { id: 'b', name: 'Benfica' },
  { id: 'f', name: 'Fátima' },
]

const none = { shown: [], used: [] }

describe('recentUnits', () => {
  it('sem histórico, a ativa entra no lugar das primeiras do A–Z', () => {
    expect(recentUnits(units, none, null).map((u) => u.id)).toEqual(['a', 'b', 'c'])
    expect(recentUnits(units, none, 'b').map((u) => u.id)).toEqual(['a', 'b', 'c'])
    expect(recentUnits(units, none, 'm').map((u) => u.id)).toEqual(['a', 'b', 'm'])
  })

  it('ignora ids que não existem mais e completa em ordem alfabética', () => {
    expect(recentUnits(units, { shown: ['x', 'm'], used: ['m'] }, 'm').map((u) => u.id)).toEqual([
      'm',
      'a',
      'b',
    ])
  })
})

describe('rememberUnit', () => {
  const start = { shown: ['a', 'b', 'c'], used: ['b', 'c', 'a'] }

  it('trocar entre as que aparecem não mexe na ordem', () => {
    const next = rememberUnit(start, units, 'b', 'c')
    expect(next.shown).toEqual(['a', 'b', 'c'])
    expect(next.used).toEqual(['c', 'b', 'a'])
  })

  it('uma escondida entra no fim e sai a menos usada, não a última', () => {
    expect(rememberUnit(start, units, 'b', 'f').shown).toEqual(['b', 'c', 'f'])
  })

  it('a unidade de onde se saiu nunca é a que sai', () => {
    const next = rememberUnit({ shown: ['a', 'b', 'c'], used: [] }, units, 'c', 'f')
    expect(next.shown).toContain('c')
    expect(next.shown.at(-1)).toBe('f')
  })

  it('aceita o formato antigo (lista em ordem de uso)', () => {
    const legacy = { shown: ['m', 'a'], used: ['m', 'a'] }
    expect(rememberUnit(legacy, units, 'm', 'f').shown).toEqual(['m', 'a', 'f'])
  })
})

describe('searchUnits', () => {
  it('ignora acento e caixa e devolve em ordem alfabética', () => {
    expect(searchUnits(units, 'FATI').map((u) => u.id)).toEqual(['f'])
    expect(searchUnits(units, 'co').map((u) => u.id)).toEqual(['c'])
    expect(searchUnits(units, '  ').map((u) => u.id)).toEqual(['a', 'b', 'c', 'f', 'm'])
  })
})
