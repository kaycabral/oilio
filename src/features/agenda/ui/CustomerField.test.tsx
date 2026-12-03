import { describe, expect, it } from 'vitest'
import { draftFromQuery } from './CustomerField'

describe('draftFromQuery', () => {
  it('prefills the mobile when the search was a phone number', () => {
    expect(draftFromQuery('(11) 99999-0000')).toEqual({ name: '', mobile: '11999990000' })
  })

  it('prefills the name otherwise', () => {
    expect(draftFromQuery('Pedro')).toEqual({ name: 'Pedro', mobile: '' })
    expect(draftFromQuery('Sala 1234')).toEqual({ name: 'Sala 1234', mobile: '' })
    expect(draftFromQuery('')).toEqual({ name: '', mobile: '' })
  })
})
