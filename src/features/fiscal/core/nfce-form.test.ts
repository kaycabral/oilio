import { nfceErrorMessage, parseNfceSettingsForm } from '@/features/fiscal/core/nfce-form'
import { describe, expect, it } from 'vitest'

function form(values: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}

const valid = {
  unitId: 'unit-a',
  enabled: 'on',
  environment: 'homologation',
  stateRegistration: '05.345.678-9',
  cityIbgeCode: '1302603',
  series: '1',
  nextNumber: '1520',
  cscId: '000001',
  cscSecret: '',
  defaultCfop: '5102',
  defaultCsosn: '102',
  defaultPisCofinsCst: '49',
}

describe('parseNfceSettingsForm', () => {
  it('reads a complete setup, keeping only digits', () => {
    expect(parseNfceSettingsForm(form(valid))).toEqual({
      unitId: 'unit-a',
      enabled: true,
      environment: 'homologation',
      stateRegistration: '053456789',
      cityIbgeCode: '1302603',
      series: 1,
      nextNumber: 1520,
      cscId: '000001',
      cscSecret: null,
      defaultCfop: '5102',
      defaultCsosn: '102',
      defaultPisCofinsCst: '49',
    })
  })

  it('keeps issuing off when the switch is off', () => {
    const { enabled: _enabled, ...rest } = valid
    const parsed = parseNfceSettingsForm(form(rest))
    expect(typeof parsed === 'object' && parsed.enabled).toBe(false)
  })

  it.each([
    ['environment', 'staging', 'Ambiente inválido'],
    ['stateRegistration', '', 'Informe a Inscrição Estadual'],
    ['cityIbgeCode', '130260', 'O código IBGE do município tem 7 dígitos'],
    ['series', '1000', 'Série inválida'],
    ['nextNumber', '0', 'Próximo número inválido'],
    ['defaultCfop', '510', 'CFOP inválido'],
    ['defaultCsosn', '101', 'CSOSN inválido'],
    ['defaultPisCofinsCst', '4', 'CST de PIS/COFINS inválido'],
  ])('refuses an invalid %s', (name, value, message) => {
    expect(parseNfceSettingsForm(form({ ...valid, [name]: value }))).toBe(message)
  })
})

describe('nfceErrorMessage', () => {
  it('explains SEFAZ rejections with their reason', () => {
    expect(nfceErrorMessage('rejected', 'Falha no Schema XML')).toBe(
      'Nota rejeitada pela SEFAZ: Falha no Schema XML',
    )
    expect(nfceErrorMessage('denied')).toBe('Uso denegado pela SEFAZ.')
  })

  it('translates known codes and falls back for unknown ones', () => {
    expect(nfceErrorMessage('product_without_ncm')).toMatch(/NCM/)
    expect(nfceErrorMessage('???')).toBe('Não foi possível concluir. Tente de novo.')
  })
})
