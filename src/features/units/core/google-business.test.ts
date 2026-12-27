import { describe, expect, it } from 'vitest'

import {
  googleBusinessAuthorizeUrl,
  googleBusinessConfig,
  googleBusinessLocations,
  parseGoogleBusinessProfile,
} from '@/features/units/core/google-business'

describe('googleBusinessConfig', () => {
  it('stays off without the Google client id', () => {
    expect(
      googleBusinessConfig({
        clientId: undefined,
        redirectUri: undefined,
        supabaseUrl: 'https://x.supabase.co',
      }),
    ).toBeNull()
    expect(
      googleBusinessConfig({ clientId: ' ', redirectUri: 'https://r', supabaseUrl: undefined }),
    ).toBeNull()
  })

  it('stays off without a place for the callback', () => {
    expect(
      googleBusinessConfig({ clientId: 'id', redirectUri: undefined, supabaseUrl: undefined }),
    ).toBeNull()
  })

  it('points the callback at the Edge Function by default', () => {
    expect(
      googleBusinessConfig({
        clientId: 'id',
        redirectUri: undefined,
        supabaseUrl: 'https://x.supabase.co/',
      }),
    ).toEqual({
      clientId: 'id',
      redirectUri: 'https://x.supabase.co/functions/v1/google-business/callback',
    })
  })

  it('honours an explicit redirect URI', () => {
    expect(
      googleBusinessConfig({
        clientId: 'id',
        redirectUri: 'https://r/cb',
        supabaseUrl: 'https://x',
      }),
    ).toEqual({
      clientId: 'id',
      redirectUri: 'https://r/cb',
    })
  })
})

describe('googleBusinessAuthorizeUrl', () => {
  it('asks for business.manage offline with forced consent and the state', () => {
    const url = new URL(
      googleBusinessAuthorizeUrl({ clientId: 'id', redirectUri: 'https://r/cb' }, 'st'),
    )
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'id',
      redirect_uri: 'https://r/cb',
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/business.manage',
      access_type: 'offline',
      prompt: 'consent',
      state: 'st',
    })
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
