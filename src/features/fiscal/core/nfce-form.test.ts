import {
  nfceErrorMessage,
  parseNfceRetailForm,
  parseNfceSettingsForm,
  parseVoidNumbersForm,
  skippedNumbersNotice,
  unitStateRegistrationError,
} from '@/features/fiscal/core/nfce-form'
import { describe, expect, it } from 'vitest'

function form(values: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}

const valid = {
  unitId: 'unit-a',
  enabled: 'on',
  stateRegistration: '05.345.678-5',
  cityIbgeCode: '1302603',
  series: '1',
  nextNumber: '1520',
  cscId: '000001',
  cscSecret: '',
  defaultCfop: '5102',
  defaultCsosn: '102',
  defaultPisCofinsCst: '49',
  defaultIcmsCst: '00',
  defaultIcmsRate: '',
  defaultPisRate: '0,65',
  defaultCofinsRate: '3',
  defaultIbsCbsCst: '000',
  defaultIbsCbsClassification: '000001',
}

describe('parseNfceSettingsForm', () => {
  it('reads a complete setup, keeping only digits', () => {
    expect(parseNfceSettingsForm(form(valid))).toEqual({
      unitId: 'unit-a',
      enabled: true,
      stateRegistration: '053456785',
      cityIbgeCode: '1302603',
      series: 1,
      nextNumber: 1520,
      cscId: '000001',
      cscSecret: null,
      defaultCfop: '5102',
      defaultCsosn: '102',
      defaultPisCofinsCst: '49',
      defaultIcmsCst: '00',
      defaultIcmsRate: 0,
      defaultPisRate: 0.65,
      defaultCofinsRate: 3,
      defaultIbsCbsCst: '000',
      defaultIbsCbsClassification: '000001',
      simplesIbsCbs: false,
    })
  })

  it('keeps issuing off when the switch is off', () => {
    const { enabled: _enabled, ...rest } = valid
    const parsed = parseNfceSettingsForm(form(rest))
    expect(typeof parsed === 'object' && parsed.enabled).toBe(false)
  })

  it.each([
    ['stateRegistration', '', 'Informe a Inscrição Estadual'],
    ['stateRegistration', '000000000', 'Inscrição Estadual inválida: confira os dígitos'],
    ['cityIbgeCode', '130260', 'O código IBGE do município tem 7 dígitos'],
    ['series', '1000', 'Série inválida'],
    ['nextNumber', '0', 'Próximo número inválido'],
    ['defaultCfop', '510', 'CFOP inválido'],
    ['defaultCsosn', '104', 'CSOSN inválido'],
    [
      'defaultCsosn',
      '500',
      'O padrão da unidade não pode ser de substituição tributária: cada produto na ST precisa do próprio CEST.',
    ],
    [
      'defaultIcmsCst',
      '60',
      'O padrão da unidade não pode ser de substituição tributária: cada produto na ST precisa do próprio CEST.',
    ],
    ['defaultIcmsCst', '10', 'CST do ICMS inválido'],
    ['defaultIcmsRate', '101', 'Alíquotas vão de 0 a 100%'],
    ['defaultIbsCbsCst', '00', 'O CST do IBS/CBS tem 3 dígitos'],
    ['defaultIbsCbsClassification', '1', 'A classificação tributária tem 6 dígitos'],
    ['defaultPisCofinsCst', '4', 'CST de PIS/COFINS inválido'],
  ])('refuses an invalid %s', (name, value, message) => {
    expect(parseNfceSettingsForm(form({ ...valid, [name]: value }))).toBe(message)
  })
})

describe('parseVoidNumbersForm', () => {
  const voidForm = {
    unitId: 'unit-a',
    series: '1',
    firstNumber: '10',
    lastNumber: '12',
    reason: 'Numeração pulada por falha',
  }

  it('reads the range to void', () => {
    expect(parseVoidNumbersForm(form(voidForm))).toEqual({
      unitId: 'unit-a',
      series: 1,
      firstNumber: 10,
      lastNumber: 12,
      reason: 'Numeração pulada por falha',
    })
  })

  it.each([
    ['unitId', '', 'Unidade não informada'],
    ['series', '1000', 'Série inválida'],
    ['firstNumber', '0', 'Informe os números a inutilizar'],
    ['lastNumber', '9', 'O último número não pode ser menor que o primeiro'],
    ['reason', 'curto', 'Descreva o motivo com 15 a 255 caracteres'],
  ])('refuses an invalid %s', (name, value, message) => {
    expect(parseVoidNumbersForm(form({ ...voidForm, [name]: value }))).toBe(message)
  })
})

describe('parseNfceRetailForm', () => {
  const retail = {
    unitId: 'unit-a',
    buyerIdThreshold: '10.000,00',
    scaleCodeLength: '5',
    scaleValue: 'price',
    offlineContingency: 'on',
  }

  it('reads the retail settings', () => {
    expect(parseNfceRetailForm(form(retail))).toEqual({
      unitId: 'unit-a',
      buyerIdThresholdCents: 1000000,
      scaleCodeLength: 5,
      scaleValue: 'price',
      offlineContingency: true,
      autoIssue: false,
    })
  })

  it('reads the automatic issue at checkout', () => {
    expect(parseNfceRetailForm(form({ ...retail, autoIssue: 'on' }))).toMatchObject({
      autoIssue: true,
    })
  })

  it.each([
    ['unitId', '', 'Unidade não informada'],
    ['buyerIdThreshold', '', 'Informe o valor a partir do qual o CPF é exigido'],
    ['scaleCodeLength', '7', 'O código do produto na etiqueta tem 4, 5 ou 6 dígitos'],
    ['scaleValue', 'both', 'Escolha o que a etiqueta traz'],
  ])('refuses an invalid %s', (name, value, message) => {
    expect(parseNfceRetailForm(form({ ...retail, [name]: value }))).toBe(message)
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
    expect(nfceErrorMessage('internal_error')).toMatch(/inesperado/)
    expect(nfceErrorMessage('???')).toBe('Não foi possível concluir. Tente de novo.')
  })
})

describe('skippedNumbersNotice', () => {
  it('tells which numbers SEFAZ refused for good', () => {
    expect(skippedNumbersNotice([3])).toBe(
      'O número 3 já estava inutilizado ou usado na SEFAZ e foi pulado.',
    )
    expect(skippedNumbersNotice([3, 4])).toBe(
      'Os números 3, 4 já estavam inutilizados ou usados na SEFAZ e foram pulados.',
    )
  })

  it('says nothing when no number was skipped', () => {
    expect(skippedNumbersNotice(undefined)).toBeNull()
    expect(skippedNumbersNotice([])).toBeNull()
  })
})

describe('unitStateRegistrationError', () => {
  const settings = { stateRegistration: '053456785', cityIbgeCode: '1302603' }

  it('accepts a registration valid for the unit state', () => {
    expect(unitStateRegistrationError(settings, 'am')).toBeNull()
  })

  it('refuses a registration whose check digit fails in the unit state', () => {
    expect(unitStateRegistrationError({ ...settings, stateRegistration: '053456789' }, 'AM')).toBe(
      'Inscrição Estadual inválida para a UF da unidade (AM): confira os dígitos',
    )
  })

  it('refuses a city outside the unit state', () => {
    expect(unitStateRegistrationError(settings, 'SP')).toBe(
      'O município informado não é da UF da unidade (SP): confira o endereço da unidade',
    )
  })

  it('refuses a unit without a state', () => {
    expect(unitStateRegistrationError(settings, '')).toBe(
      'Preencha a UF no endereço da unidade antes de configurar a nota fiscal',
    )
  })
})
