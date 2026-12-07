import { describe, expect, it } from 'vitest'
import { pushRecentUnit, recentUnits, searchUnits } from './unit-switcher'

const units = [
  { id: 'c', name: 'Cocó' },
  { id: 'a', name: 'Aldeota' },
  { id: 'm', name: 'Meireles' },
  { id: 'b', name: 'Benfica' },
  { id: 'f', name: 'Fátima' },
]

describe('pushRecentUnit', () => {
  it('põe a unidade usada na frente, sem repetir, até 3', () => {
    expect(pushRecentUnit(['a', 'b', 'c'], 'b')).toEqual(['b', 'a', 'c'])
    expect(pushRecentUnit(['a', 'b', 'c'], 'm')).toEqual(['m', 'a', 'b'])
    expect(pushRecentUnit([], 'a')).toEqual(['a'])
  })
})

describe('recentUnits', () => {
  it('mostra a ativa primeiro e depois as recentes', () => {
    expect(recentUnits(units, ['b', 'm'], 'f').map((u) => u.id)).toEqual(['f', 'b', 'm'])
  })

  it('ignora ids que não existem mais e completa em ordem alfabética', () => {
    expect(recentUnits(units, ['x', 'm'], 'm').map((u) => u.id)).toEqual(['m', 'a', 'b'])
  })

  it('sem unidade ativa nem histórico, usa as primeiras do A–Z', () => {
    expect(recentUnits(units, [], null).map((u) => u.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('searchUnits', () => {
  it('ignora acento e caixa e devolve em ordem alfabética', () => {
    expect(searchUnits(units, 'FATI').map((u) => u.id)).toEqual(['f'])
    expect(searchUnits(units, 'co').map((u) => u.id)).toEqual(['c'])
    expect(searchUnits(units, '  ').map((u) => u.id)).toEqual(['a', 'b', 'c', 'f', 'm'])
  })
})
