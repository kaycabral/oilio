import { expect, test } from '../fixtures'

test.describe('Link do QR de leads do cupom NFC-e', () => {
  test('leva à home com a origem da loja nas UTMs', async ({ request }) => {
    const response = await request.get('/n/tj-ferragem', { maxRedirects: 0 })
    expect(response.status()).toBe(307)
    expect(response.headers()['location']).toBe(
      '/?utm_source=nfce&utm_medium=qr&utm_campaign=danfe&utm_content=tj-ferragem',
    )
  })

  test('recusa código fora do formato', async ({ request }) => {
    const response = await request.get('/n/TJ_Ferragem', { maxRedirects: 0 })
    expect(response.status()).not.toBe(307)
  })
})
