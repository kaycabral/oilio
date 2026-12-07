import { describe, expect, it } from 'vitest'
import { parseVtex, vtexSource } from './vtex'

const EAN = '7897255914588'

const PRODUCT = {
  productName: 'Argamassa Interna Porcelanato Cinza 20kg Quartzolit',
  brand: 'QUARTZOLIT',
  link: 'https://www.obramax.com.br/argamassa/p',
  categories: ['/Pisos e Revestimentos/Argamassas/', '/Pisos e Revestimentos/'],
  items: [
    { ean: '0000000000000', images: [] },
    { ean: EAN, images: [{ imageUrl: 'https://img/1.jpg' }] },
  ],
}

describe('parseVtex', () => {
  it('reads the product whose item carries the EAN', () => {
    expect(parseVtex('vtex:obramax.com.br', JSON.stringify([PRODUCT]), EAN)).toEqual({
      source: 'vtex:obramax.com.br',
      found: true,
      name: 'Argamassa Interna Porcelanato Cinza 20kg Quartzolit',
      brand: 'QUARTZOLIT',
      category: 'Argamassas',
      ncm: null,
      photoUrl: 'https://img/1.jpg',
      url: 'https://www.obramax.com.br/argamassa/p',
    })
  })

  it('tolerates missing optional fields', () => {
    const bare = { productName: ' ', brand: 3, items: [{ ean: EAN }] }
    expect(parseVtex('s', JSON.stringify([bare]), EAN)).toMatchObject({
      found: true,
      name: null,
      brand: null,
      category: null,
      photoUrl: null,
      url: null,
    })
  })

  it('reads a category path made only of slashes as no category', () => {
    const product = { ...PRODUCT, categories: ['//'] }
    expect(parseVtex('s', JSON.stringify([product]), EAN).category).toBeNull()
  })

  it('misses when no item has the EAN', () => {
    const other = { ...PRODUCT, items: [{ ean: '1' }] }
    const noItems = { productName: 'x' }
    expect(parseVtex('s', JSON.stringify([other, noItems, 'junk']), EAN).found).toBe(false)
  })

  it('misses on a non-array or invalid body', () => {
    expect(parseVtex('s', '{"a":1}', EAN).found).toBe(false)
    expect(parseVtex('s', '<html>', EAN).found).toBe(false)
  })
})

describe('vtexSource', () => {
  it('queries the public search by EAN', async () => {
    const urls: string[] = []
    const source = vtexSource('www.obramax.com.br')
    const observation = await source.observe(EAN, (url) => {
      urls.push(url)
      return Promise.resolve(JSON.stringify([PRODUCT]))
    })
    expect(source.id).toBe('vtex:obramax.com.br')
    expect(source.weight).toBe(3)
    expect(urls).toEqual([
      `https://www.obramax.com.br/api/catalog_system/pub/products/search?fq=alternateIds_Ean:${EAN}`,
    ])
    expect(observation.found).toBe(true)
  })

  it('misses when the store has no answer', async () => {
    const observation = await vtexSource('joli.com.br', 1).observe(EAN, () => Promise.resolve(null))
    expect(observation).toMatchObject({ source: 'vtex:joli.com.br', found: false })
  })
})
