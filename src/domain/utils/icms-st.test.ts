import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { classifyIcms, type StRule } from './icms-st'

const MIGRATION = path.resolve(
  __dirname,
  '../../../supabase/migrations/20270104110000_fiscal_st_rules.sql',
)

function loadRules(): StRule[] {
  const sql = readFileSync(MIGRATION, 'utf8')
  const row =
    /\('([A-Z]{2})', '(\d{2})', '(\d{7})', ARRAY\[([^\]]*)\], '((?:[^']|'')*)', '([\d-]+)', NULL,/g
  return [...sql.matchAll(row)].map((match) => ({
    uf: match[1] ?? '',
    segment: match[2] ?? '',
    cest: match[3] ?? '',
    ncmPrefixes: (match[4] ?? '').split(',').map((part) => part.trim().replace(/'/g, '')),
    description: (match[5] ?? '').replace(/''/g, "'"),
    validFrom: match[6] ?? '',
    validTo: null,
  }))
}

const rules = loadRules()

function classify(ncm: string | null, description: string, cest: string | null = null) {
  return classifyIcms({
    uf: 'AM',
    regime: 'simples',
    operation: 'internal-sale',
    ncm,
    cest,
    description,
    rules,
    on: '2026-12-24',
  })
}

describe('classifyIcms (AM, Simples, internal sale)', () => {
  it('loads every AM entry of the migration', () => {
    expect(rules.length).toBe(876)
  })

  it.each([
    ['82011000', 'Pá quadrada'],
    ['82013000', 'Enxada larga'],
    ['82022000', 'Serra de madeira'],
    ['82054000', 'Talhadeira 10"'],
    ['35061090', 'Cola de contato 75g'],
    ['38244000', 'Vedacit 1L'],
    ['68071000', 'Fita asfáltica 10cm'],
    ['73066100', 'Metalon 20x20'],
    ['38140000', 'Thinner 900ml'],
    ['32141020', 'Massa corrida 25kg'],
  ])('leaves %s (%s) out of ST', (ncm, description) => {
    const result = classify(ncm, description)
    expect(result).toMatchObject({ status: 'normal', cfop: '5102', csosn: '102', cest: null })
  })

  it('keeps the CEST of an item off the AM list (Conv. 142 item not adopted)', () => {
    expect(classify('82013000', 'Enxada', '08.004.00')).toMatchObject({
      status: 'normal',
      csosn: '102',
      cest: '0800400',
    })
    expect(classify('38244000', 'Vedacit', '2806300')).toMatchObject({ status: 'normal' })
  })

  it('classifies cement as ST with its CEST', () => {
    expect(classify('25232910', 'Cimento CP II 50kg')).toMatchObject({
      status: 'st',
      cfop: '5405',
      csosn: '500',
      cest: '0500100',
    })
  })

  it.each([
    ['32081010', 'Tinta esmalte sintético'],
    ['32091010', 'Tinta acrílica fosca 18L'],
    ['32100010', 'Látex PVA 3,6L'],
  ])('classifies paint %s as ST (24.001.00)', (ncm, description) => {
    expect(classify(ncm, description)).toMatchObject({ status: 'st', cest: '2400100' })
  })

  it('takes the construction entry for plastic pipe fittings', () => {
    const result = classify('39174090', 'Te 20mm soldável')
    expect(result).toMatchObject({ status: 'st', cest: '1000600' })
    expect(result.candidates.map((rule) => rule.cest)).toEqual(['0100200', '1000600'])
  })

  it('picks the most specific entry the description supports', () => {
    expect(classify('85395200', 'Lâmpada LED 9W')).toMatchObject({ cest: '0900500' })
    expect(classify('85395200', 'Lâmpada bulbo 9W')).toMatchObject({ cest: '0900500' })
    expect(classify('39219090', 'Telha plástica ondulada')).toMatchObject({ cest: '1001000' })
  })

  it('trusts a CEST that matches a listed entry', () => {
    expect(classify('85395200', 'Bulbo 9W', '09.001.00')).toMatchObject({
      status: 'st',
      cest: '0900100',
    })
  })

  it('ignores a CEST from an out-of-context segment when the activity has an entry', () => {
    expect(classify('39174090', 'Joelho 50mm soldável', '0100200')).toMatchObject({
      status: 'st',
      cest: '1000600',
    })
    expect(classify('87169090', 'Peça de reboque', '0112700')).toMatchObject({
      status: 'st',
      cest: '0112700',
    })
  })

  it('reads grout as mortar', () => {
    expect(classify('32149000', 'Rejunte cinza 1kg')).toMatchObject({
      status: 'st',
      cest: '1000300',
    })
  })

  it('sends a wheelbarrow to review: its NCM is listed only for trailer parts', () => {
    const result = classify('87169090', 'Carro de mão')
    expect(result).toMatchObject({ status: 'review', cfop: null, csosn: null, cest: null })
    expect(result.reason).toContain('fora da atividade')
  })

  it('sends narrow entries without description evidence to review', () => {
    expect(classify('73269090', 'Suporte de TV articulado')).toMatchObject({ status: 'review' })
    expect(classify('39269090', 'Martelo de borracha')).toMatchObject({ status: 'review' })
    expect(classify('73269090', 'Abraçadeira tipo D 1"')).toMatchObject({
      status: 'st',
      cest: '1006200',
    })
  })

  it('sends a description that falls into an exception to review', () => {
    expect(classify('70091000', 'Espelho retrovisor automotivo')).toMatchObject({
      status: 'review',
    })
    expect(classify('70099100', 'Espelho 40x60')).toMatchObject({ status: 'st', cest: '1008000' })
  })

  it('sends ties between entries to review', () => {
    const result = classify('32061100', 'Xadrez pó')
    expect(result.status).toBe('review')
    expect(result.reason).toContain('Mais de um CEST')
    expect(classify('39219090', 'Rolo 50m')).toMatchObject({ status: 'review' })
    expect(classify('39219090', 'Chapa PVC')).toMatchObject({ status: 'st', cest: '1001200' })
  })

  it('needs an 8-digit NCM', () => {
    expect(classify(null, 'Sem NCM')).toMatchObject({ status: 'review', candidates: [] })
    expect(classify('3917', 'Tubo')).toMatchObject({ status: 'review' })
  })

  it('honours the validity window, the state and the context segments', () => {
    const cement = rules.find((rule) => rule.cest === '0500100')
    if (!cement) throw new Error('missing cement')
    const expired = { ...cement, validTo: '2024-12-31' }
    const base = {
      regime: 'simples' as const,
      operation: 'internal-sale' as const,
      ncm: '25232910',
      cest: null,
      description: 'Cimento',
      on: '2026-12-24',
    }
    expect(classifyIcms({ ...base, uf: 'AM', rules: [expired] }).status).toBe('normal')
    expect(classifyIcms({ ...base, uf: 'PA', rules: [cement] }).status).toBe('normal')
    expect(classifyIcms({ ...base, uf: 'AM', rules: [cement], segments: ['10'] }).status).toBe(
      'review',
    )
    expect(
      classifyIcms({ ...base, uf: 'AM', rules: [{ ...cement, validFrom: '2027-01-01' }] }).status,
    ).toBe('normal')
  })
})
