import { describe, expect, it } from 'vitest'
import { googleReviewRequest } from './google-review-request'

const base = { reviewUrl: 'https://g.page/r/x/review', businessName: 'Barbearia do Zé' }

describe('googleReviewRequest', () => {
  it('is absent while the unit has no review link', () => {
    expect(
      googleReviewRequest({ ...base, reviewUrl: null, customerName: 'Ana', customerMobile: null }),
    ).toBeNull()
  })

  it('goes straight to the customer mobile with the link in the text', () => {
    const request = googleReviewRequest({
      ...base,
      customerName: 'Ana Souza',
      customerMobile: '(85) 99999-1234',
    })
    expect(request?.toCustomer).toBe(true)
    expect(request?.href).toContain('5585999991234')
    expect(decodeURIComponent(request?.href ?? '')).toContain('https://g.page/r/x/review')
  })

  it('falls back to the contact picker without a mobile', () => {
    const request = googleReviewRequest({ ...base, customerName: null, customerMobile: null })
    expect(request?.toCustomer).toBe(false)
    expect(decodeURIComponent(request?.href ?? '')).toContain('Oi!')
  })
})
