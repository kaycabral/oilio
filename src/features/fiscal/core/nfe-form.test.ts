import {
  nfeErrorMessage,
  parseFiscalRecipientForm,
  parseNfeCancelForm,
  parseNfeContingencyForm,
  parseNfeCorrectionForm,
  parseNfeIssueForm,
  parseNfeSettingsForm,
} from '@/features/fiscal/core/nfe-form'
import { describe, expect, it } from 'vitest'

function form(values: Record<string, string>): FormData {
  const data = new FormData()
  for (const [key, value] of Object.entries(values)) data.set(key, value)
  return data
}

describe('parseNfeSettingsForm', () => {
  const valid = {
    unitId: 'unit-a',
    enabled: 'on',
    series: '1',
    nextNumber: '10',
  }

  it('reads the setup', () => {
    expect(parseNfeSettingsForm(form(valid))).toEqual({
      unitId: 'unit-a',
      enabled: true,
      series: 1,
      nextNumber: 10,
    })
  })

  it.each([
    ['unitId', '', 'Unidade não informada'],
    ['series', '890', 'Série inválida (0 a 889)'],
    ['nextNumber', '0', 'Próximo número inválido'],
  ])('refuses an invalid %s', (name, value, message) => {
    expect(parseNfeSettingsForm(form({ ...valid, [name]: value }))).toBe(message)
  })
})

describe('parseNfeContingencyForm', () => {
  it('turns contingency off', () => {
    expect(parseNfeContingencyForm(form({ unitId: 'u', type: 'off' }))).toEqual({
      unitId: 'u',
      type: null,
      reason: null,
    })
  })

  it('turns SVC on with a reason', () => {
    expect(
      parseNfeContingencyForm(
        form({ unitId: 'u', type: 'svc-an', reason: 'SEFAZ do estado fora do ar' }),
      ),
    ).toEqual({ unitId: 'u', type: 'svc-an', reason: 'SEFAZ do estado fora do ar' })
  })

  it.each([
    [{ unitId: '' }, 'Unidade não informada'],
    [{ unitId: 'u', type: 'svc-xx' }, 'Contingência inválida'],
    [{ unitId: 'u', type: 'svc-rs', reason: 'curto' }, 'Descreva o motivo com 15 a 256 caracteres'],
  ])('refuses %o', (values, message) => {
    expect(parseNfeContingencyForm(form(values))).toBe(message)
  })
})

describe('parseFiscalRecipientForm', () => {
  const valid = {
    taxId: '11.444.777/0001-61',
    name: 'Cliente Ltda',
    ieIndicator: '1',
    stateRegistration: '110.042.490.114',
    email: 'compras@cliente.com',
    street: 'Rua B',
    number: '',
    district: 'Centro',
    cityIbgeCode: '3550308',
    cityName: 'São Paulo',
    state: 'sp',
    postalCode: '01001-000',
  }

  it('reads a company recipient', () => {
    expect(parseFiscalRecipientForm(form(valid))).toEqual({
      id: null,
      taxId: '11444777000161',
      name: 'Cliente Ltda',
      stateRegistration: '110042490114',
      ieIndicator: 1,
      email: 'compras@cliente.com',
      street: 'Rua B',
      number: 'S/N',
      complement: null,
      district: 'Centro',
      cityIbgeCode: '3550308',
      cityName: 'São Paulo',
      state: 'SP',
      postalCode: '01001000',
    })
  })

  it('drops the state registration of a non-contributor', () => {
    const parsed = parseFiscalRecipientForm(
      form({ ...valid, taxId: '529.982.247-25', ieIndicator: '9' }),
    )
    expect(typeof parsed === 'object' && parsed.stateRegistration).toBeNull()
  })

  it.each([
    ['taxId', '11444777000100', 'CPF ou CNPJ inválido'],
    ['name', 'A', 'Informe o nome ou a razão social'],
    ['ieIndicator', '3', 'Indicador de IE inválido'],
    ['street', '', 'Informe rua e bairro'],
    ['cityIbgeCode', '355030', 'O código IBGE do município tem 7 dígitos'],
    ['cityName', '', 'Informe o município'],
    ['state', 'S', 'UF inválida'],
    ['postalCode', '0100', 'O CEP tem 8 dígitos'],
    ['stateRegistration', '123456789', 'Inscrição Estadual inválida para a UF do destinatário'],
    ['email', 'sem-arroba', 'E-mail inválido'],
  ])('refuses an invalid %s', (name, value, message) => {
    expect(parseFiscalRecipientForm(form({ ...valid, [name]: value }))).toBe(message)
  })
})

describe('parseNfeIssueForm', () => {
  it('reads the recipient and no DIFAL', () => {
    expect(parseNfeIssueForm(form({ orderId: 'o', recipientId: 'r' }))).toEqual({
      orderId: 'o',
      recipientId: 'r',
      difal: null,
    })
  })

  it('reads the DIFAL rates', () => {
    expect(
      parseNfeIssueForm(
        form({ orderId: 'o', recipientId: 'r', difalInternalRate: '18', difalFcpRate: '2' }),
      ),
    ).toEqual({ orderId: 'o', recipientId: 'r', difal: { internalRate: 18, fcpRate: 2 } })
  })

  it.each([
    [{ recipientId: 'r' }, 'Comanda não informada'],
    [{ orderId: 'o' }, 'Escolha o destinatário'],
    [{ orderId: 'o', recipientId: 'r', difalInternalRate: '120' }, 'Alíquotas vão de 0 a 100%'],
  ])('refuses %o', (values, message) => {
    expect(parseNfeIssueForm(form(values))).toBe(message)
  })
})

describe('events', () => {
  it('reads a correction letter', () => {
    expect(
      parseNfeCorrectionForm(
        form({ orderId: 'o', documentId: 'd', correction: 'Corrige o número do endereço' }),
      ),
    ).toEqual({ orderId: 'o', documentId: 'd', text: 'Corrige o número do endereço' })
  })

  it('refuses a short cancellation reason or a missing document', () => {
    expect(parseNfeCancelForm(form({ orderId: 'o', documentId: 'd', reason: 'curto' }))).toBe(
      'Escreva de 15 a 255 caracteres',
    )
    expect(parseNfeCancelForm(form({ orderId: 'o' }))).toBe('Nota não informada')
  })
})

describe('nfeErrorMessage', () => {
  it('explains SEFAZ rejections and denials', () => {
    expect(nfeErrorMessage('rejected', 'Falha no Schema XML')).toBe(
      'NF-e rejeitada pela SEFAZ: Falha no Schema XML',
    )
    expect(nfeErrorMessage('denied')).toBe('Uso denegado pela SEFAZ.')
  })

  it('maps known codes and falls back', () => {
    expect(nfeErrorMessage('already_issued')).toBe('Esta comanda já tem NF-e emitida.')
    expect(nfeErrorMessage('sefaz_unavailable')).toMatch(/ative a contingência SVC/)
    expect(nfeErrorMessage('contingency_unavailable')).not.toMatch(/ative/)
    expect(nfeErrorMessage('internal_error')).not.toMatch(/SEFAZ/)
    expect(nfeErrorMessage('something_else')).toBe('Não foi possível concluir. Tente de novo.')
  })
})
