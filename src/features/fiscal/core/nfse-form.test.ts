import {
  nfseErrorMessage,
  parseNfseCancelForm,
  parseNfseCustomer,
  parseNfseReplaceForm,
  parseNfseSettingsForm,
} from '@/features/fiscal/core/nfse-form'
import { describe, expect, it } from 'vitest'

function form(values: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}

const valid = {
  unitId: 'unit-a',
  enabled: 'on',
  municipalRegistration: '12.345-6',
  cityIbgeCode: '1302603',
  series: '1',
  nextNumber: '10',
  defaultNationalCode: '06.01.01',
  defaultNbs: '',
  issRate: '2,5',
  simplesTaxRate: '6',
  specialRegime: '0',
  ibsCbs: 'on',
  operationCode: '100301',
  defaultIbsCbsCst: '000',
  defaultIbsCbsClassification: '000001',
}

describe('parseNfseSettingsForm', () => {
  it('reads a complete setup, keeping only digits', () => {
    expect(parseNfseSettingsForm(form(valid))).toEqual({
      unitId: 'unit-a',
      enabled: true,
      municipalRegistration: '123456',
      cityIbgeCode: '1302603',
      series: 1,
      nextNumber: 10,
      defaultNationalCode: '060101',
      defaultNbs: null,
      issRate: 2.5,
      simplesTaxRate: 6,
      specialRegime: 0,
      ibsCbs: true,
      operationCode: '100301',
      defaultIbsCbsCst: '000',
      defaultIbsCbsClassification: '000001',
    })
  })

  it('keeps blank optional fields empty', () => {
    const parsed = parseNfseSettingsForm(
      form({
        ...valid,
        enabled: '',
        municipalRegistration: '',
        defaultNationalCode: '',
        simplesTaxRate: '',
      }),
    )
    expect(parsed).toMatchObject({
      enabled: false,
      municipalRegistration: null,
      defaultNationalCode: null,
      simplesTaxRate: null,
    })
  })

  it.each([
    ['unitId', '', 'Unidade não informada'],
    ['municipalRegistration', '1234567890123456', 'Inscrição Municipal inválida'],
    ['cityIbgeCode', '130260', 'O código IBGE do município tem 7 dígitos'],
    ['series', '0', 'Série inválida'],
    ['nextNumber', '0', 'Próximo número inválido'],
    ['defaultNationalCode', '0601', 'O código de tributação nacional tem 6 dígitos'],
    ['defaultNbs', '1', 'O código NBS tem 9 dígitos'],
    ['specialRegime', '7', 'Regime especial inválido'],
    ['issRate', '6', 'A alíquota do ISS vai de 0 a 5%'],
    ['simplesTaxRate', '-1', 'A alíquota do Simples vai de 0 a 100%'],
    ['operationCode', '1', 'O indicador da operação (cIndOp) tem 6 dígitos'],
    ['defaultIbsCbsCst', '00', 'O CST do IBS/CBS tem 3 dígitos'],
    ['defaultIbsCbsClassification', '1', 'A classificação tributária tem 6 dígitos'],
  ])('refuses an invalid %s', (name, value, message) => {
    expect(parseNfseSettingsForm(form({ ...valid, [name]: value }))).toBe(message)
  })

  it('needs the service code to enable issuing', () => {
    expect(parseNfseSettingsForm(form({ ...valid, defaultNationalCode: '' }))).toBe(
      'Para ativar, informe o código de tributação nacional do serviço',
    )
  })
})

describe('parseNfseCustomer', () => {
  it('accepts CPF or CNPJ with the name, or nothing', () => {
    expect(
      parseNfseCustomer(form({ customerTaxId: '123.456.789-09', customerName: ' Maria ' })),
    ).toEqual({ taxId: '12345678909', name: 'Maria' })
    expect(parseNfseCustomer(form({ customerName: 'Maria' }))).toBeNull()
    expect(parseNfseCustomer(form({ customerTaxId: '123', customerName: 'Maria' }))).toBe(
      'CPF ou CNPJ inválido',
    )
  })

  it('requires the name with a CPF or CNPJ', () => {
    expect(parseNfseCustomer(form({ customerTaxId: '00.000.000/0001-91' }))).toBe(
      'Informe o nome ou a razão social do cliente',
    )
    expect(
      parseNfseCustomer(form({ customerTaxId: '00000000000191', customerName: 'x'.repeat(151) })),
    ).toBe('Informe o nome ou a razão social do cliente')
  })
})

describe('parseNfseCancelForm', () => {
  const cancel = {
    orderId: 'ord-1',
    documentId: 'doc-1',
    reason: '2',
    description: 'Serviço não foi prestado',
  }

  it('reads the cancellation', () => {
    expect(parseNfseCancelForm(form(cancel))).toEqual({
      orderId: 'ord-1',
      documentId: 'doc-1',
      reason: 2,
      description: 'Serviço não foi prestado',
    })
  })

  it.each([
    ['documentId', '', 'Nota não informada'],
    ['reason', '3', 'Escolha o motivo do cancelamento'],
    ['description', 'curto', 'Descreva o motivo com 15 a 255 caracteres'],
  ])('refuses an invalid %s', (name, value, message) => {
    expect(parseNfseCancelForm(form({ ...cancel, [name]: value }))).toBe(message)
  })
})

describe('parseNfseReplaceForm', () => {
  it('reads the replacement and refuses a short reason', () => {
    const replace = {
      orderId: 'ord-1',
      documentId: 'doc-1',
      description: 'Valor do serviço corrigido',
    }
    expect(parseNfseReplaceForm(form(replace))).toEqual({
      ...replace,
      customerTaxId: null,
      customerName: null,
    })
    expect(parseNfseReplaceForm(form({ ...replace, description: 'x' }))).toBe(
      'Descreva o motivo com 15 a 255 caracteres',
    )
    expect(parseNfseReplaceForm(form({ ...replace, orderId: '' }))).toBe('Nota não informada')
  })

  it('carries the taker, which needs a name with the CPF/CNPJ', () => {
    const replace = {
      orderId: 'ord-1',
      documentId: 'doc-1',
      description: 'Valor do serviço corrigido',
      customerTaxId: '00.000.000/0001-91',
    }
    expect(parseNfseReplaceForm(form({ ...replace, customerName: ' Empresa Teste ' }))).toEqual({
      ...replace,
      customerTaxId: '00000000000191',
      customerName: 'Empresa Teste',
    })
    expect(parseNfseReplaceForm(form(replace))).toBe('Informe o nome ou a razão social do cliente')
    expect(parseNfseReplaceForm(form({ ...replace, customerTaxId: '123' }))).toBe(
      'CPF ou CNPJ inválido',
    )
  })
})

describe('nfseErrorMessage', () => {
  it('explains Sefin refusals and known errors', () => {
    expect(nfseErrorMessage('rejected', 'E0312 código inválido')).toBe(
      'NFS-e recusada: E0312 código inválido',
    )
    expect(nfseErrorMessage('invalid_dps')).toBe('NFS-e recusada.')
    expect(nfseErrorMessage('no_services')).toBe(
      'A NFS-e lista serviços; esta comanda não tem nenhum.',
    )
    expect(nfseErrorMessage('whatever')).toBe('Não foi possível concluir. Tente de novo.')
  })
})
