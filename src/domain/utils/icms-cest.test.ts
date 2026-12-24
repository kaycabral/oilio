import { describe, expect, it } from 'vitest'

import { icmsStCestError, isCest, isIcmsStCode } from './icms-cest'

describe('ICMS-ST needs a CEST', () => {
  it.each(['201', '202', '203', '500', '10', '30', '60', '70'])('treats %s as ST', (code) => {
    expect(isIcmsStCode(code)).toBe(true)
  })

  it.each(['101', '102', '103', '300', '400', '900', '00', '20', '40', '90', null, undefined])(
    'does not treat %s as ST',
    (code) => {
      expect(isIcmsStCode(code)).toBe(false)
    },
  )

  it('checks the CEST shape', () => {
    expect(isCest('0500100')).toBe(true)
    expect(isCest('050010')).toBe(false)
    expect(isCest(null)).toBe(false)
  })

  it('refuses an ST code without a valid CEST', () => {
    expect(icmsStCestError('500', null)).toBe(
      'Produto com substituição tributária (CSOSN 500) precisa do CEST de 7 dígitos.',
    )
    expect(icmsStCestError('60', '123')).toBe(
      'Produto com substituição tributária (CST 60) precisa do CEST de 7 dígitos.',
    )
  })

  it('accepts ST with a CEST and any code off ST', () => {
    expect(icmsStCestError('500', '0500100')).toBeNull()
    expect(icmsStCestError('102', null)).toBeNull()
    expect(icmsStCestError(undefined, null)).toBeNull()
  })
})
