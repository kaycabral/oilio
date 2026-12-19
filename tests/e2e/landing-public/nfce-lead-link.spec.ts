import { expect, test } from '../fixtures'

test.describe('Link do QR de leads do cupom NFC-e', () => {
  test('leva à Edge Function do lead com o código da loja', async ({ request }) => {
    const response = await request.get('/n/tj-ferragem', { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    const location = new URL(response.headers()['location'] ?? '')
    expect(location.pathname).toBe('/functions/v1/lead-qr')
    expect(location.searchParams.get('store')).toBe('tj-ferragem')
  })

  test('repassa a nota e as UTMs para a Edge Function', async ({ request }) => {
    const response = await request.get('/n/tj-ferragem?d=doc-1&utm_campaign=natal', {
      maxRedirects: 0,
    })
    expect(response.status()).toBe(307)
    const location = new URL(response.headers()['location'] ?? '')
    expect(location.pathname).toBe('/functions/v1/lead-qr')
    expect(location.searchParams.get('store')).toBe('tj-ferragem')
    expect(location.searchParams.get('d')).toBe('doc-1')
    expect(location.searchParams.get('utm_campaign')).toBe('natal')
  })

  test('recusa código fora do formato', async ({ request }) => {
    const response = await request.get('/n/TJ_Ferragem', { maxRedirects: 0 })
    expect(response.status()).not.toBe(307)
  })
})
