import { describe, expect, it } from 'vitest'
import { cestForNcm } from './cest'
import { CEST_NCM, CEST_SOURCE } from './cest-table'

const TABLE = {
  '0100300': ['39181000'],
  '0100200': ['3917'],
  '1000100': ['39172100'],
  '0200100': ['22011000', '22021000'],
  '0300100': ['22021000'],
}

describe('cestForNcm', () => {
  it('fills the CEST of an NCM listed by its full code under a single CEST', () => {
    expect(cestForNcm('39181000', TABLE)).toBe('0100300')
    expect(cestForNcm('22011000', TABLE)).toBe('0200100')
  })

  it('leaves it manual when the NCM is ambiguous or only its position is listed', () => {
    expect(cestForNcm('22021000', TABLE)).toBeNull()
    expect(cestForNcm('39172100', TABLE)).toBeNull()
    expect(cestForNcm('39173000', TABLE)).toBeNull()
    expect(cestForNcm('99999999', TABLE)).toBeNull()
    expect(cestForNcm(null, TABLE)).toBeNull()
    expect(cestForNcm('3918', TABLE)).toBeNull()
  })

  it('ships the CONFAZ table with its source', () => {
    expect(CEST_SOURCE).toContain('Convênio ICMS 142/2018')
    expect(Object.keys(CEST_NCM).length).toBeGreaterThan(1000)
    expect(cestForNcm('39263000')).toBe('0100500')
  })
})
