import {
  difalUnverifiedMessage,
  nfeErrorMessage,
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

describe('parseNfeIssueForm', () => {
  it('reads the customer and no DIFAL', () => {
    expect(parseNfeIssueForm(form({ orderId: 'o', customerId: 'c' }))).toEqual({
      orderId: 'o',
      customerId: 'c',
    })
  })

  it.each([
    [{ customerId: 'c' }, 'Comanda não informada'],
    [{ orderId: 'o' }, 'Escolha o cliente da nota'],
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

describe('DIFAL refusal', () => {
  it('names the destination state', () => {
    expect(nfeErrorMessage('difal_unverified:MS')).toBe(difalUnverifiedMessage('MS'))
    expect(difalUnverifiedMessage('MS')).toContain('consumidor final de MS')
  })

  it('keeps the generic message without a state', () => {
    expect(nfeErrorMessage('difal_unverified')).toContain('validando as alíquotas de DIFAL')
  })
})
