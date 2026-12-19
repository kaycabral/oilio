import { canLookUpIss, IssRateLookup, issSuggestion } from '@/features/fiscal/core/nfse-iss'
import { describe, expect, it } from 'vitest'

const rate = (value: number, description = 'Barbearia', municipalCode = '100') => ({
  municipalCode,
  description,
  rate: value,
})

describe('issSuggestion', () => {
  it('suggests the single rate of the service', () => {
    expect(
      issSuggestion({
        status: 'found',
        agreement: true,
        rates: [rate(5), rate(5, 'Outro', '200')],
      }),
    ).toEqual({
      rate: 5,
      text: 'O município informa ISS de 5% para este serviço na NFS-e Nacional.',
    })
    expect(issSuggestion({ status: 'found', agreement: true, rates: [rate(2.5)] })?.text).toContain(
      '2,5%',
    )
  })

  it('lists the options when the municipality has more than one rate', () => {
    const suggestion = issSuggestion({
      status: 'found',
      agreement: true,
      rates: [rate(5, 'Ensino'), rate(2, 'Decisão judicial', '700')],
    })
    expect(suggestion?.rate).toBeNull()
    expect(suggestion?.text).toContain('5% (Ensino); 2% (Decisão judicial)')
  })

  it('falls back to manual entry when no rate is usable', () => {
    expect(issSuggestion({ status: 'found', agreement: true, rates: [rate(9)] })).toEqual({
      rate: null,
      text: 'Informe a alíquota do ISS manualmente.',
    })
    expect(issSuggestion({ status: 'not_found', agreement: false })?.text).toContain('não aderiu')
    expect(issSuggestion({ status: 'not_found', agreement: true })?.text).toContain(
      'não informou alíquota',
    )
  })

  it('says nothing when the lookup did not run or failed', () => {
    expect(issSuggestion(null)).toBeNull()
    expect(issSuggestion({ status: 'unavailable' })).toBeNull()
  })

  it('parses only known answers', () => {
    expect(IssRateLookup.safeParse({ status: 'found', agreement: null, rates: [] }).success).toBe(
      true,
    )
    expect(IssRateLookup.safeParse({ status: 'weird' }).success).toBe(false)
  })
})

describe('canLookUpIss', () => {
  it('needs municipality, cTribNac and a certificate', () => {
    const base = { cityIbgeCode: '1302603', nationalCode: '06.01.01', hasCertificate: true }
    expect(canLookUpIss(base)).toBe(true)
    expect(canLookUpIss({ ...base, hasCertificate: false })).toBe(false)
    expect(canLookUpIss({ ...base, cityIbgeCode: '13026' })).toBe(false)
    expect(canLookUpIss({ ...base, nationalCode: '0601' })).toBe(false)
  })
})
