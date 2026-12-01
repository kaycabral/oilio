import { describe, expect, it } from 'vitest'

import { NonEmptyString, NonNegativeInt } from './value-objects'

describe('NonEmptyString', () => {
  it('decodes a non-empty string', () => {
    expect(NonEmptyString.parse('abc')).toBe('abc')
  })

  it('rejects the empty string', () => {
    expect(() => NonEmptyString.parse('')).toThrow()
  })
})

describe('NonNegativeInt', () => {
  it('decodes zero and positive integers', () => {
    expect(NonNegativeInt.parse(0)).toBe(0)
    expect(NonNegativeInt.parse(1500)).toBe(1500)
  })

  it('rejects a negative number', () => {
    expect(() => NonNegativeInt.parse(-1)).toThrow()
  })

  it('rejects a fractional number', () => {
    expect(() => NonNegativeInt.parse(10.5)).toThrow()
  })
})
