import { difalRatesAt, nfeDocumentFromRow, nfeSettingsFromRow } from '@/shared/db/mappers/nfe'
import { describe, expect, it } from 'vitest'

const AT = '2026-12-09T15:00:00+00:00'

const row = {
  id: 'doc',
  order_id: 'ord',
  purpose: 'sale',
  returns_id: null,
  recipient: { name: 'Cliente Ltda', taxId: '11444777000161' },
  environment: 'homologation',
  series: 1,
  number: 3,
  status: 'authorized',
  emission_type: 7,
  access_key: '1'.repeat(44),
  status_message: 'Autorizado',
  protocol: '113000000000001',
  authorized_at: AT,
  cancel_protocol: null,
  cancelled_at: null,
  total_cents: 3000,
  danfe_html: '<html/>',
  returned_items: null,
  created_at: AT,
}

describe('nfeDocumentFromRow', () => {
  it('maps the document with its corrections in order', () => {
    const document = nfeDocumentFromRow(row, [
      {
        document_id: 'doc',
        sequence: 2,
        correction: 'Segunda correção da nota',
        protocol: '2',
        created_at: AT,
      },
      {
        document_id: 'other',
        sequence: 1,
        correction: 'De outra nota fiscal',
        protocol: '9',
        created_at: AT,
      },
      {
        document_id: 'doc',
        sequence: 1,
        correction: 'Primeira correção da nota',
        protocol: '1',
        created_at: AT,
      },
    ])
    expect(document.recipientName).toBe('Cliente Ltda')
    expect(document.contingency).toBe(true)
    expect(document.hasDanfe).toBe(true)
    expect(document.corrections.map((c) => c.sequence)).toEqual([1, 2])
    expect(document.corrections.map((c) => c.protocol)).toEqual(['1', '2'])
    expect(document.protocol).toBe('113000000000001')
  })

  it('reads a normal emission without DANFE nor recipient name', () => {
    const document = nfeDocumentFromRow(
      { ...row, recipient: [], emission_type: 1, danfe_html: null },
      [],
    )
    expect(document.recipientName).toBe('')
    expect(document.contingency).toBe(false)
    expect(document.hasDanfe).toBe(false)
  })
})

describe('nfeSettingsFromRow', () => {
  it('maps the contingency', () => {
    expect(
      nfeSettingsFromRow({
        unit_id: 'u',
        enabled: true,
        environment: 'production',
        series: 1,
        next_number: 5,
        contingency: 'svc-an',
        contingency_reason: 'SEFAZ do estado fora do ar',
        contingency_since: AT,
      }).contingency,
    ).toBe('svc-an')
  })
})

describe('difalRatesAt', () => {
  const row = {
    uf: 'AL',
    internal_rate: 20.5,
    fcp_rate: 0,
    base_rule: 'single',
    valid_from: '2026-04-01',
    valid_to: null,
    verified: true,
  }

  it('keeps the row in force at the date, sorted by state', () => {
    const rows = [
      row,
      { ...row, internal_rate: 19, valid_from: null, valid_to: '2026-04-01' },
      { ...row, uf: 'AC', internal_rate: 19, valid_from: null },
      { ...row, uf: 'MS', internal_rate: 17, valid_from: null, verified: false },
    ]
    expect(difalRatesAt(rows, '2026-12-24')).toEqual([
      { state: 'AC', internalRate: 19, fcpRate: 0, verified: true },
      { state: 'AL', internalRate: 20.5, fcpRate: 0, verified: true },
      { state: 'MS', internalRate: 17, fcpRate: 0, verified: false },
    ])
    expect(difalRatesAt(rows, '2026-03-31')[1]?.internalRate).toBe(19)
  })

  it('does not release a double base', () => {
    expect(difalRatesAt([{ ...row, base_rule: 'double' }], '2026-12-24')[0]?.verified).toBe(false)
  })
})
