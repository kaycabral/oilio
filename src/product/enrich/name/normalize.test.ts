import { describe, expect, it } from 'vitest'
import {
  displayBrand,
  displayWord,
  extractMeasures,
  fold,
  isSpanish,
  stripAds,
  voteKey,
  words,
} from './normalize'

describe('fold / voteKey', () => {
  it('folds accents and case', () => {
    expect(fold('Sifão')).toBe('sifao')
  })

  it('merges plural and gender forms', () => {
    expect(voteKey('Interna')).toBe(voteKey('interno'))
    expect(voteKey('Porcelanatos')).toBe(voteKey('Porcelanato'))
    expect(voteKey('gás')).toBe('gas')
    expect(voteKey('Aço')).toBe('aco')
  })
})

describe('stripAds', () => {
  it('removes marketing phrases', () => {
    expect(stripAds('Argamassa Segurança E Qualidade Na Sua Obra Oferta Promoção').trim()).toBe(
      'Argamassa',
    )
  })
})

describe('extractMeasures', () => {
  it('pulls normalized measures out of the name', () => {
    const { measures, rest } = extractMeasures('Tinta 18 Litros Fosco 3,6L desemp 12X25,6cm 4"')
    expect(measures).toEqual(['18L', '3,6L', '12x25,6cm', '4"'])
    expect(words(rest)).toEqual(['Tinta', 'Fosco', 'desemp'])
  })

  it('keeps unit-like word starts', () => {
    expect(extractMeasures('Kit 2 mangueiras 20kg').measures).toEqual(['20kg'])
  })
})

describe('words / isSpanish', () => {
  it('splits and trims punctuation', () => {
    expect(words(' (Sifão), Branco - ')).toEqual(['Sifão', 'Branco'])
  })

  it('detects Spanish names', () => {
    expect(isSpanish('Sifon Flexible Blanco')).toBe(true)
    expect(isSpanish('Sifão Branco')).toBe(false)
  })
})

describe('displayWord / displayBrand', () => {
  it('lowercases inner stopwords only', () => {
    expect(displayWord('PARA', false)).toBe('para')
    expect(displayWord('para', true)).toBe('Para')
  })

  it('restores spelling and expands ERP abbreviations', () => {
    expect(displayWord('SIFAO', true)).toBe('Sifão')
    expect(displayWord('UNIV', false)).toBe('Universal')
  })

  it('keeps acronyms and title-cases shouting words', () => {
    expect(displayWord('PVC', false)).toBe('PVC')
    expect(displayWord('FECHADURA', true)).toBe('Fechadura')
    expect(displayWord('soldável', false)).toBe('Soldável')
    expect(displayWord('X', false)).toBe('X')
  })

  it('formats brands', () => {
    expect(displayBrand('STAM')).toBe('Stam')
    expect(displayBrand('Weber Quartzolit')).toBe('Weber Quartzolit')
    expect(displayBrand('3M')).toBe('3M')
  })
})
