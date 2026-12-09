import {
  isValidStateRegistrationFor,
  STATE_REGISTRATION_STATES,
  stateOfIbgeCity,
} from '@/domain/utils/state-registration'
import { describe, expect, it } from 'vitest'

const EXAMPLES: Record<string, { valid: string[]; invalid: string[] }> = {
  AC: {
    valid: ['0100482300112', '0100000000082', '0112345678940'],
    invalid: ['0100482300199'],
  },
  AL: { valid: ['240000048', '240123450', '243000014'], invalid: ['240123456'] },
  AP: { valid: ['030123459', '030170011', '030190225', '030190231'], invalid: ['030123450'] },
  AM: { valid: ['123123127', '041234561', '070000018'], invalid: ['123123123'] },
  BA: { valid: ['12345663', '61234557', '100000306', '17345613'], invalid: ['12345678'] },
  CE: { valid: ['060000015', '023456787', '061234567'], invalid: ['060000019'] },
  DF: {
    valid: ['0730000100109', '0734567890103', '0812345678952'],
    invalid: ['1234567890123'],
  },
  ES: { valid: ['999999990', '123123127', '081234562'], invalid: ['123123123'] },
  GO: { valid: ['109876547', '101234562', '101031051'], invalid: ['123123123'] },
  MA: { valid: ['120000385', '123456789'], invalid: ['123123123'] },
  MT: { valid: ['00130000019', '00130000027', '12345678900'], invalid: ['12345678901'] },
  MS: { valid: ['283123125', '501234560', '280000014'], invalid: ['123123123'] },
  MG: {
    valid: ['0623079040081', '0010000000175', '3130000000027'],
    invalid: ['1231231239999'],
  },
  PA: { valid: ['159999995', '750000023'], invalid: ['159999999'] },
  PB: { valid: ['160000017', '060000015'], invalid: ['060000019'] },
  PR: { valid: ['1234567850', '9012345663'], invalid: ['1234567899'] },
  PE: {
    valid: ['032141840', '18100100000049', '123456797'],
    invalid: ['032141899', '18100100000040'],
  },
  PI: { valid: ['012345679', '192345672', '190000015'], invalid: ['012345678'] },
  RJ: { valid: ['12123124', '78123451'], invalid: ['12123129'] },
  RN: {
    valid: ['200400401', '2000400400', '201234564', '2012345670'],
    invalid: ['200400409'],
  },
  RS: { valid: ['2243658792', '0960123458'], invalid: ['2241234567'] },
  RO: { valid: ['101625213', '00000000625213', '12345678901231'], invalid: ['101123456'] },
  RR: {
    valid: [
      '240066281',
      '240017556',
      '240034290',
      '240013603',
      '240082668',
      '240061536',
      '240073562',
      '240054674',
      '240041455',
      '240013407',
    ],
    invalid: ['123456788'],
  },
  SC: { valid: ['251040852', '250000016'], invalid: ['123123123'] },
  SP: {
    valid: ['110042490114', 'P011004243002', 'P012345675000'],
    invalid: ['123123123123', 'P123456789002'],
  },
  SE: { valid: ['271234563', '270000011'], invalid: ['123123123'] },
  TO: { valid: ['29010227836', '010227830', '29020000009'], invalid: ['121231239'] },
}

describe('isValidStateRegistrationFor', () => {
  it('has a rule for every state', () => {
    expect(STATE_REGISTRATION_STATES).toHaveLength(27)
  })

  it.each(Object.entries(EXAMPLES))('checks the digits of %s', (state, { valid, invalid }) => {
    for (const value of valid) expect(isValidStateRegistrationFor(state, value), value).toBe(true)
    for (const value of invalid) {
      expect(isValidStateRegistrationFor(state, value), value).toBe(false)
    }
  })

  it('ignores punctuation and refuses ISENTO, empty and P outside SP', () => {
    expect(isValidStateRegistrationFor('AM', '05.312.345-0')).toBe(true)
    expect(isValidStateRegistrationFor('AM', 'ISENTO')).toBe(false)
    expect(isValidStateRegistrationFor('AM', '')).toBe(false)
    expect(isValidStateRegistrationFor('AM', 'P05312345')).toBe(false)
    expect(() => isValidStateRegistrationFor('XX', '1')).toThrow()
  })

  it('maps an IBGE city code to its state', () => {
    expect(stateOfIbgeCity('1302603')).toBe('AM')
    expect(stateOfIbgeCity('3550308')).toBe('SP')
    expect(stateOfIbgeCity('9900000')).toBeUndefined()
  })
})
