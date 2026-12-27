import { assertEquals } from '@std/assert'
import { authorizeUrl } from './google.ts'

Deno.test('authorizeUrl asks for business.manage offline with forced consent and the state', () => {
  const url = new URL(authorizeUrl('id', 'https://r/cb', 'st'))
  assertEquals(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth')
  assertEquals(Object.fromEntries(url.searchParams), {
    client_id: 'id',
    redirect_uri: 'https://r/cb',
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/business.manage',
    access_type: 'offline',
    prompt: 'consent',
    state: 'st',
  })
})
