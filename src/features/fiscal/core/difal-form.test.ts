import { parseDifalRateForm } from '@/features/fiscal/core/difal-form'
import { describe, expect, it } from 'vitest'

function form(values: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}

describe('parseDifalRateForm', () => {
  it('reads the state rates', () => {
    expect(parseDifalRateForm(form({ state: 'rj', internalRate: '20', fcpRate: '2' }))).toEqual({
      state: 'RJ',
      internalRate: 20,
      fcpRate: 2,
    })
  })

  it('goes back to the default rate', () => {
    expect(parseDifalRateForm(form({ state: 'RJ', reset: 'on' }))).toEqual({
      state: 'RJ',
      internalRate: null,
      fcpRate: 0,
    })
  })

  it('treats a blank FCP as zero', () => {
    expect(parseDifalRateForm(form({ state: 'SP', internalRate: '18,5' }))).toEqual({
      state: 'SP',
      internalRate: 18.5,
      fcpRate: 0,
    })
  })

  it.each([
    [{ state: 'X' }, 'UF inválida'],
    [{ state: 'SP' }, 'Informe a alíquota interna'],
    [{ state: 'SP', internalRate: '101' }, 'Alíquotas vão de 0 a 100%'],
  ])('refuses %o', (values, error) => {
    expect(parseDifalRateForm(form(values))).toBe(error)
  })
})
