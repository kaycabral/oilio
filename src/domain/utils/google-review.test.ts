import { describe, expect, it } from 'vitest'
import { buildGoogleReviewMessage, parseGoogleReviewUrl } from './google-review'

describe('parseGoogleReviewUrl', () => {
  it('accepts the links Google hands out for reviews', () => {
    for (const url of [
      'https://g.page/r/CabcDEF123/review',
      'https://maps.app.goo.gl/AbCdEf',
      'https://search.google.com/local/writereview?placeid=ChIJ123',
      'https://www.google.com.br/maps/place/Barbearia',
    ]) {
      expect(parseGoogleReviewUrl(url)).toEqual({ ok: true, url })
    }
  })

  it('clears the link when empty and adds https when missing', () => {
    expect(parseGoogleReviewUrl('  ')).toEqual({ ok: true, url: null })
    expect(parseGoogleReviewUrl('g.page/r/abc/review')).toEqual({
      ok: true,
      url: 'https://g.page/r/abc/review',
    })
  })

  it('refuses http, other hosts, broken and oversized links', () => {
    expect(parseGoogleReviewUrl('http://g.page/r/abc').ok).toBe(false)
    expect(parseGoogleReviewUrl('https://google.com.evil.example/x').ok).toBe(false)
    expect(parseGoogleReviewUrl('https://evil.example/g.page').ok).toBe(false)
    expect(parseGoogleReviewUrl('https://exa mple').ok).toBe(false)
    expect(parseGoogleReviewUrl(`https://g.page/${'a'.repeat(500)}`).ok).toBe(false)
  })
})

describe('buildGoogleReviewMessage', () => {
  it('greets by first name and carries the link', () => {
    const message = buildGoogleReviewMessage({
      customerName: '  Ana Souza ',
      businessName: 'Barbearia do Zé',
      reviewUrl: 'https://g.page/r/x/review',
    })
    expect(message.startsWith('Oi, Ana!')).toBe(true)
    expect(message).toContain('Barbearia do Zé')
    expect(message.endsWith('https://g.page/r/x/review')).toBe(true)
  })

  it('falls back to a plain greeting without a name', () => {
    expect(
      buildGoogleReviewMessage({
        customerName: null,
        businessName: 'Zé',
        reviewUrl: 'https://g.page/r',
      }),
    ).toMatch(/^Oi! /)
  })
})
