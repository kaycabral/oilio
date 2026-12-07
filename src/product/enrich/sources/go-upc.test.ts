import { describe, expect, it } from 'vitest'
import { goUpcSource, parseGoUpc } from './go-upc'

const EAN = '7897451469622'
const URL = `https://go-upc.com/search?q=${EAN}`

function page(ean: string): string {
  return `
    <h1 class="product-name">Cortag Desempenadeira Lisa 12X25,6cm Cabo Plástico</h1>
    <img src="https://go-upc.s3.amazonaws.com/images/463056794.png" alt="Photo"/>
    <td class="metadata-label">EAN</td>
            <td>${ean}</td>
    <td class="metadata-label">Brand</td>
            <td>Cortag</td>
    <td class="metadata-label">Category</td>
            <td></td>`
}

describe('parseGoUpc', () => {
  it('reads the product page of the EAN', () => {
    expect(parseGoUpc(page(EAN), EAN, URL)).toEqual({
      source: 'go-upc',
      found: true,
      name: 'Cortag Desempenadeira Lisa 12X25,6cm Cabo Plástico',
      brand: 'Cortag',
      category: null,
      ncm: null,
      photoUrl: 'https://go-upc.s3.amazonaws.com/images/463056794.png',
      url: URL,
    })
  })

  it('misses without a product or with another EAN', () => {
    expect(parseGoUpc('<p>not found</p>', EAN, URL).found).toBe(false)
    expect(parseGoUpc(page('1'), EAN, URL).found).toBe(false)
  })
})

describe('goUpcSource', () => {
  it('fetches the search page', async () => {
    const source = goUpcSource()
    expect(source).toMatchObject({ id: 'go-upc', weight: 2 })
    expect((await source.observe(EAN, () => Promise.resolve(page(EAN)))).found).toBe(true)
    expect((await goUpcSource(1).observe(EAN, () => Promise.resolve(null))).found).toBe(false)
  })
})
