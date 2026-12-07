import { describe, expect, it } from 'vitest'
import { cleanText, decodeEntities, firstMatch, missing, onlyNcm, toEan } from './html'

describe('decodeEntities', () => {
  it('decodes hex, decimal and named entities', () => {
    expect(decodeEntities('&#xE7;&#XE3;&#233;&amp;&NBSP;')).toBe('çãé& ')
  })

  it('keeps an unknown named entity as is', () => {
    expect(decodeEntities('a &foo; b')).toBe('a &foo; b')
  })
})

describe('cleanText', () => {
  it('drops tags and collapses whitespace', () => {
    expect(cleanText('  <b>Sifão</b>\n  Branco ')).toBe('Sifão Branco')
  })

  it('is null for blank text', () => {
    expect(cleanText(' <br/> ')).toBeNull()
  })
})

describe('firstMatch', () => {
  it('returns the cleaned first group', () => {
    expect(firstMatch('<h1>Tinta &amp; Cia</h1>', /<h1>([^<]*)/)).toBe('Tinta & Cia')
  })

  it('is null without a match', () => {
    expect(firstMatch('<h2>x</h2>', /<h1>([^<]*)/)).toBeNull()
  })
})

describe('onlyNcm', () => {
  it('keeps exactly eight digits', () => {
    expect(onlyNcm('3917.40.90')).toBe('39174090')
    expect(onlyNcm('123')).toBeNull()
    expect(onlyNcm(null)).toBeNull()
  })
})

describe('missing / toEan', () => {
  it('builds an empty observation', () => {
    expect(missing('go-upc')).toEqual({
      source: 'go-upc',
      found: false,
      name: null,
      brand: null,
      category: null,
      ncm: null,
      photoUrl: null,
      url: null,
    })
  })

  it('drops the GTIN-14 padding zero', () => {
    expect(toEan('07898923820347')).toBe('7898923820347')
    expect(toEan('17898923820344')).toBe('17898923820344')
  })
})
