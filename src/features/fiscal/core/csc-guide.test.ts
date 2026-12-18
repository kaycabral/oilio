import { describe, expect, it } from 'vitest'
import { cscGuideUrl } from './csc-guide'

describe('cscGuideUrl', () => {
  it('points every state to its own SEFAZ', () => {
    expect(cscGuideUrl(' sp ')).toBe('https://portal.fazenda.sp.gov.br/servicos/nfce')
    for (const state of ['AC', 'AM', 'BA', 'DF', 'MG', 'PR', 'RJ', 'RS', 'SC', 'TO']) {
      expect(cscGuideUrl(state)).toMatch(/^https?:\/\/[^/]+\.gov\.br\//)
    }
  })

  it('has nothing for an unknown state', () => {
    expect(cscGuideUrl('XX')).toBeNull()
    expect(cscGuideUrl(null)).toBeNull()
    expect(cscGuideUrl('toString')).toBeNull()
  })
})
