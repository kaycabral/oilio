import { describe, expect, it } from 'vitest'
import { memberActionCopy, orphanUnitsWarning, toggleInSet } from './member-dialog'

describe('orphanUnitsWarning', () => {
  it('agrees in number', () => {
    expect(orphanUnitsWarning(['Centro'])).toMatch(/^A unidade Centro ficou sem profissional/)
    expect(orphanUnitsWarning(['A', 'B'])).toMatch(/^As unidades A, B ficaram sem profissional/)
  })
})

describe('memberActionCopy', () => {
  it('names the member when removing', () => {
    const copy = memberActionCopy('remove', false, 'Ana')
    expect(copy.title).toBe('Remover Ana?')
    expect(copy.confirm).toBe('Remover')
    expect(copy.done).toBe('Ana saiu da equipe')
  })

  it('offers to reactivate a suspended member', () => {
    const copy = memberActionCopy('suspend', true, 'Ana')
    expect(copy.title).toBe('Reativar Ana?')
    expect(copy.done).toBe('Acesso reativado')
  })

  it('offers to suspend an active member', () => {
    const copy = memberActionCopy('suspend', false, 'Ana')
    expect(copy.title).toBe('Suspender Ana?')
    expect(copy.confirm).toBe('Suspender')
  })
})

describe('toggleInSet', () => {
  it('adds and removes without mutating the input', () => {
    const base = new Set(['a'])
    expect([...toggleInSet(base, 'b', true)]).toEqual(['a', 'b'])
    expect([...toggleInSet(base, 'a', false)]).toEqual([])
    expect([...base]).toEqual(['a'])
  })
})
