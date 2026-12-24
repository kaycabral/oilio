import { describe, expect, it } from 'vitest'

import {
  classificationChange,
  classificationOf,
  describeClassification,
  formatNcm,
  parseClassificationChange,
  peersAppliedMessage,
  peersPrompt,
} from './tax-classification'

const before = { ncm: '25232910', cfop: '5102', icmsCode: '102', cest: null }
const after = { ncm: '25232910', cfop: '5405', icmsCode: '500', cest: '0500100' }

describe('tax classification', () => {
  it('reads the classification of an item', () => {
    expect(
      classificationOf({
        ncm: '25232910',
        cest: null,
        fiscal: { cfop: '5102', icms: { code: '102' } },
      }),
    ).toEqual(before)
    expect(classificationOf({})).toEqual({ ncm: null, cfop: null, icmsCode: null, cest: null })
  })

  it('offers a change only when both sides have an NCM and something differs', () => {
    expect(classificationChange(before, after)).toEqual({ from: before, to: after })
    expect(classificationChange(before, before)).toBeNull()
    expect(classificationChange({ ...before, ncm: null }, after)).toBeNull()
    expect(classificationChange(before, { ...after, ncm: null })).toBeNull()
    expect(classificationChange(before, { ...before, cfop: '5101' })).not.toBeNull()
    expect(classificationChange(before, { ...before, icmsCode: '103' })).not.toBeNull()
    expect(classificationChange(before, { ...before, cest: '0500100' })).not.toBeNull()
    expect(classificationChange(before, { ...before, ncm: '25232990' })).not.toBeNull()
  })

  it('parses the confirm form', () => {
    expect(parseClassificationChange(before, after)).toEqual({ from: before, to: after })
    expect(parseClassificationChange({ ...before, cfop: undefined }, after)).toEqual({
      from: { ...before, cfop: null },
      to: after,
    })
  })

  it('refuses malformed sides', () => {
    expect(parseClassificationChange(null, after)).toBe('Classificação fiscal inválida.')
    expect(parseClassificationChange(before, { ...after, ncm: null })).toBe(
      'Classificação fiscal inválida.',
    )
    expect(parseClassificationChange(before, { ...after, cfop: 5405 })).toBe(
      'Classificação fiscal inválida.',
    )
    expect(parseClassificationChange(before, { ...after, cest: '123' })).toBe(
      'Classificação fiscal inválida.',
    )
  })

  it('refuses an ST target without CEST', () => {
    expect(parseClassificationChange(before, { ...after, cest: null })).toBe(
      'Produto com substituição tributária (CSOSN 500) precisa do CEST de 7 dígitos.',
    )
  })

  it('formats', () => {
    expect(formatNcm('25232910')).toBe('2523.29.10')
    expect(formatNcm(null)).toBe('—')
    expect(formatNcm('123')).toBe('123')
    expect(describeClassification(before)).toBe(
      'NCM 2523.29.10 · CFOP 5102 · CST/CSOSN 102 · CEST —',
    )
    expect(describeClassification({ ncm: null, cfop: null, icmsCode: null, cest: '0500100' })).toBe(
      'NCM — · CFOP — · CST/CSOSN — · CEST 0500100',
    )
    expect(peersPrompt(1, '25232910')).toBe(
      'Outro produto tem o NCM 2523.29.10 com a mesma tributação anterior. Aplicar a mesma classificação?',
    )
    expect(peersPrompt(3, '25232910')).toContain('Outros 3 produtos têm')
    expect(peersAppliedMessage(0)).toBe('Nenhum produto mudou: eles já tinham sido alterados.')
    expect(peersAppliedMessage(1)).toBe('1 produto atualizado.')
    expect(peersAppliedMessage(4)).toBe('4 produtos atualizados.')
  })
})
