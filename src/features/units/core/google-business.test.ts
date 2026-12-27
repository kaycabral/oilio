import { describe, expect, it } from 'vitest'

import {
  googleBusinessFunctionUrl,
  googleBusinessLocations,
  googleBusinessStartUrl,
  isGoogleBusinessConfigured,
  parseGoogleBusinessProfile,
} from '@/features/units/core/google-business'

describe('googleBusinessFunctionUrl', () => {
  it('stays off without the Supabase URL', () => {
    expect(googleBusinessFunctionUrl(undefined)).toBeNull()
    expect(googleBusinessFunctionUrl(' ')).toBeNull()
  })

  it('points at the Edge Function', () => {
    expect(googleBusinessFunctionUrl('https://x.supabase.co/')).toBe(
      'https://x.supabase.co/functions/v1/google-business',
    )
  })
})

describe('googleBusinessStartUrl', () => {
  it('hands the state to the function start route', () => {
    const url = new URL(googleBusinessStartUrl('https://x/functions/v1/google-business', 'a b'))
    expect(url.pathname).toBe('/functions/v1/google-business/start')
    expect(url.searchParams.get('state')).toBe('a b')
  })
})

describe('isGoogleBusinessConfigured', () => {
  it('is on only for an explicit configured flag', () => {
    expect(isGoogleBusinessConfigured({ configured: true })).toBe(true)
    expect(isGoogleBusinessConfigured({ configured: false })).toBe(false)
    expect(isGoogleBusinessConfigured({ configured: 'yes' })).toBe(false)
    expect(isGoogleBusinessConfigured({})).toBe(false)
    expect(isGoogleBusinessConfigured(null)).toBe(false)
    expect(isGoogleBusinessConfigured('x')).toBe(false)
  })
})

describe('parseGoogleBusinessProfile', () => {
  it('clears both fields when empty', () => {
    expect(parseGoogleBusinessProfile(' ', '')).toEqual({
      ok: true,
      websiteUri: null,
      description: null,
    })
  })

  it('completes a bare domain with https', () => {
    expect(parseGoogleBusinessProfile('ze.com.br', ' Barbearia ')).toEqual({
      ok: true,
      websiteUri: 'https://ze.com.br/',
      description: 'Barbearia',
    })
  })

  it('refuses other schemes, broken and oversized input', () => {
    expect(parseGoogleBusinessProfile('ftp://ze.com.br', '').ok).toBe(false)
    expect(parseGoogleBusinessProfile('https://', '').ok).toBe(false)
    expect(parseGoogleBusinessProfile(`https://ze.com.br/${'a'.repeat(500)}`, '').ok).toBe(false)
    expect(parseGoogleBusinessProfile('', 'a'.repeat(751)).ok).toBe(false)
  })
})

describe('googleBusinessLocations', () => {
  it('keeps only well-formed locations, titled by name when untitled', () => {
    expect(
      googleBusinessLocations([
        { name: 'locations/1', title: 'Centro' },
        { name: 'locations/2' },
        { name: 'accounts/1' },
        null,
        'x',
      ]),
    ).toEqual([
      { name: 'locations/1', title: 'Centro' },
      { name: 'locations/2', title: 'locations/2' },
    ])
    expect(googleBusinessLocations(null)).toEqual([])
  })
})
