import { describe, expect, it } from 'vitest'
import { agileCandidates, agileSource, parseAgileProduct } from './agile'

const HOST = 'www.casacardao.com.br'
const EAN = '7893858560337'
const PRODUCT_URL = `https://${HOST}/fechadura-stam-para-porta-de-enrolar-200-17085-1`
const OTHER_URL = `https://${HOST}/fechadura-stam-201-preto-17086-1`

function productPage(ean: string): string {
  return `
    <meta property="og:image" content="https://casacardao.agilecdn.com.br/17085.jpg" />
    <h1 class="product__name">FECHADURA STAM PARA PORTA DE ENROLAR 200</h1>
    <li class="product__features--ncm">Código NCM: 8301.40.00</li>
    <li class="product__features--ean">Código de Barras do Produto: ${ean}</li>
    <li class="product__features--marca">Marca: <a href="https://${HOST}/m/445/stam">STAM</a></li>`
}

const SEARCH = `
  <a href="${OTHER_URL}">a</a><a href="${OTHER_URL}">a</a>
  <a href="${PRODUCT_URL}">b</a>
  <a href="https://elsewhere.com/x-1-1">c</a>
  <a href="https://${HOST}/carrinho">d</a><a href="https://${HOST}/p-1-1?x=1">e</a>
  <a href="http://[bad">f</a>`

describe('agileCandidates', () => {
  it('lists unique product links of the host, capped', () => {
    expect(agileCandidates(SEARCH, HOST)).toEqual([OTHER_URL, PRODUCT_URL])
    const many = Array.from({ length: 8 }, (_, i) => `<a href="https://${HOST}/p-${i}-1">`).join('')
    expect(agileCandidates(many, HOST)).toHaveLength(5)
  })
})

describe('parseAgileProduct', () => {
  it('reads name, brand, NCM and photo when the EAN matches', () => {
    expect(parseAgileProduct('agile:x', productPage(EAN), EAN, PRODUCT_URL)).toEqual({
      source: 'agile:x',
      found: true,
      name: 'FECHADURA STAM PARA PORTA DE ENROLAR 200',
      brand: 'STAM',
      category: null,
      ncm: '83014000',
      photoUrl: 'https://casacardao.agilecdn.com.br/17085.jpg',
      url: PRODUCT_URL,
    })
  })

  it('rejects a page of another product', () => {
    expect(parseAgileProduct('agile:x', productPage('1'), EAN, PRODUCT_URL)).toBeNull()
  })
})

describe('agileSource', () => {
  it('opens the candidates until one carries the EAN', async () => {
    const pages: Record<string, string> = {
      [`https://${HOST}/busca?s=${EAN}`]: SEARCH,
      [OTHER_URL]: productPage('7893858560146'),
      [PRODUCT_URL]: productPage(EAN),
    }
    const source = agileSource(HOST)
    const observation = await source.observe(EAN, (url) => Promise.resolve(pages[url] ?? null))
    expect(source).toMatchObject({ id: 'agile:casacardao.com.br', weight: 1, group: 'agile' })
    expect(observation).toMatchObject({ found: true, url: PRODUCT_URL })
  })

  it('misses when no candidate matches or pages are gone', async () => {
    const search = `https://${HOST}/busca?s=${EAN}`
    const observation = await agileSource(HOST, 2).observe(EAN, (url) =>
      Promise.resolve(url === search ? SEARCH : null),
    )
    expect(observation.found).toBe(false)
  })

  it('misses when the search is gone', async () => {
    const observation = await agileSource(HOST).observe(EAN, () => Promise.resolve(null))
    expect(observation).toMatchObject({ source: 'agile:casacardao.com.br', found: false })
  })
})
