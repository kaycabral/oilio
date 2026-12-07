import { describe, expect, it } from 'vitest'
import type { Observation } from '../types'
import { buildConsensus } from './consensus'

function seen(source: string, name: string | null, extra: Partial<Observation> = {}): Observation {
  return {
    source,
    found: true,
    name,
    brand: null,
    category: null,
    ncm: null,
    photoUrl: null,
    url: null,
    ...extra,
  }
}

const WEIGHTS = new Map([
  ['obramax', 3],
  ['telhanorte', 3],
  ['joli', 3],
  ['agile', 1],
  ['goupc', 2],
])

describe('buildConsensus', () => {
  it('agrees on the Quartzolit mortar across four sources', () => {
    const consensus = buildConsensus(
      [
        seen('obramax', 'Argamassa Interna Porcelanato Cinza 20kg Quartzolit', {
          brand: 'QUARTZOLIT',
          category: 'Argamassas',
          photoUrl: 'https://img/a.jpg',
        }),
        seen('telhanorte', 'Argamassa para Porcelanato Interno Cinza 20kg Quartzolit', {
          brand: 'Weber Quartzolit',
        }),
        seen(
          'joli',
          'Argamassa 20kg Porcelanatos E Cerâmicas Interna Cinza Segurança E Qualidade Na Sua Obra Quartzolit',
          { brand: 'Quartzolit' },
        ),
        seen('goupc', 'Quartzolit Argamassa Para Porcelanato Interno 20 Kg Cinza', {
          brand: 'Quartzolit',
        }),
        { ...seen('agile', null), found: false },
      ],
      WEIGHTS,
    )
    expect(consensus).toEqual({
      name: 'Argamassa Interna Porcelanato Cinza 20kg Quartzolit',
      brand: 'Quartzolit',
      ncm: null,
      category: 'Argamassas',
      photoUrl: 'https://img/a.jpg',
      score: 85,
      leftovers: ['ceramicas'],
    })
  })

  it('cleans an ERP name, takes NCM and ignores a Spanish name', () => {
    const consensus = buildConsensus(
      [
        seen('agile', 'SIFAO SOCEL EXTEN UNIV SIMP 720MM BRANCO', {
          brand: 'SOCELPLAST',
          ncm: '39174090',
        }),
        seen('goupc', 'Sifon Flexible Plast Simple Socel Blanco', { brand: 'Socel' }),
      ],
      WEIGHTS,
    )
    expect(consensus).toMatchObject({
      name: 'Sifão Extensível Universal Simples Branco 720mm Socel',
      brand: 'Socel',
      ncm: '39174090',
      score: 80,
      leftovers: [],
    })
  })

  it('drops a word only the base uses once three sources agree', () => {
    const consensus = buildConsensus(
      [
        seen('obramax', 'Tinta Premium Fosco Branco 18L'),
        seen('telhanorte', 'Tinta Fosco Branco 18L'),
        seen('goupc', 'Tinta Fosco Branco 3,6L'),
      ],
      WEIGHTS,
    )
    expect(consensus).toMatchObject({ name: 'Tinta Fosco Branco 18L', score: 70 })
    expect(consensus?.leftovers).toEqual(['premium'])
  })

  it('trims dangling and doubled stopwords', () => {
    const consensus = buildConsensus(
      [seen('obramax', 'de Fechadura para de Porta com', { brand: 'Stam' })],
      WEIGHTS,
    )
    expect(consensus?.name).toBe('Fechadura para Porta Stam')
  })

  it('drops a word that starts the brand name', () => {
    const consensus = buildConsensus(
      [seen('agile', 'SIFAO SOCEL BRANCO 720MM', { brand: 'SOCELPLAST' })],
      WEIGHTS,
    )
    expect(consensus?.name).toBe('Sifão Branco 720mm Socelplast')
  })

  it('falls back to a Spanish name when it is the only one', () => {
    const consensus = buildConsensus([seen('unknown', 'Sifon Blanco')], WEIGHTS)
    expect(consensus).toMatchObject({ name: 'Sifon Blanco', brand: null, score: 20 })
  })

  it('breaks a brand tie by source weight and keeps the first heavier one', () => {
    const consensus = buildConsensus(
      [
        seen('agile', 'Broxa 930', { brand: 'CONDORX' }),
        seen('other', 'Broxa 930', { brand: 'CONDORX' }),
        seen('goupc', 'Broxa 930', { brand: 'Condor' }),
        seen('obramax', 'Broxa 930', { brand: 'Condor' }),
        seen('telhanorte', 'Broxa 930', { brand: 'Atlas' }),
      ],
      WEIGHTS,
    )
    expect(consensus?.brand).toBe('Condor')
  })

  it('needs a found, nameable observation', () => {
    expect(buildConsensus([], WEIGHTS)).toBeNull()
    expect(buildConsensus([seen('obramax', null)], WEIGHTS)).toBeNull()
    expect(buildConsensus([seen('obramax', 'Stam 20kg', { brand: 'Stam' })], WEIGHTS)).toBeNull()
  })
})
