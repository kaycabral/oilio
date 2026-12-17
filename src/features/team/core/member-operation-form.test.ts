import { describe, expect, it } from 'vitest'
import {
  parseMemberOperationForm,
  parseServiceCommissions,
  type MemberOperationPayload,
} from './member-operation-form'

function form(fields: Record<string, string | string[]>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) {
    if (Array.isArray(v)) v.forEach((x) => fd.append(k, x))
    else fd.set(k, v)
  }
  return fd
}

function asPayload(r: MemberOperationPayload | string): MemberOperationPayload {
  if (typeof r === 'string') throw new Error(`expected a parsed memberOperation, got: ${r}`)
  return r
}

describe('parseMemberOperationForm', () => {
  it('parses a minimal valid form (no tax, no commission)', () => {
    expect(parseMemberOperationForm(form({ unitIds: ['u1', 'u2'] }))).toEqual({
      taxIdentity: null,
      defaultCommission: null,
      unitIds: ['u1', 'u2'],
      catalogServiceIds: [],
      serviceCommissions: [],
    })
  })

  it('dedups unit + service ids and drops empties', () => {
    const r = asPayload(
      parseMemberOperationForm(
        form({ unitIds: ['u1', 'u1', '', 'u2'], catalogServiceIds: ['s1', 's1', ''] }),
      ),
    )
    expect(r.unitIds).toEqual(['u1', 'u2'])
    expect(r.catalogServiceIds).toEqual(['s1'])
  })

  it('parses a percentage commission as-is', () => {
    const r = asPayload(
      parseMemberOperationForm(
        form({ unitIds: ['u1'], commissionKind: 'percentage', commissionValue: '40' }),
      ),
    )
    expect(r.defaultCommission).toEqual({ kind: 'percentage', value: 40 })
  })

  it('parses a fixed commission to cents (comma decimal accepted)', () => {
    const r = asPayload(
      parseMemberOperationForm(
        form({ unitIds: ['u1'], commissionKind: 'fixed', commissionValue: '12,50' }),
      ),
    )
    expect(r.defaultCommission).toEqual({ kind: 'fixed', value: 1250 })
  })

  it('rejects a negative/NaN commission value', () => {
    expect(
      parseMemberOperationForm(
        form({ unitIds: ['u1'], commissionKind: 'fixed', commissionValue: '-1' }),
      ),
    ).toBe('Valor de comissão inválido')
  })

  it('requires at least one unit', () => {
    expect(parseMemberOperationForm(form({ unitIds: [] }))).toBe(
      'Profissional precisa estar vinculado a pelo menos 1 unidade',
    )
  })

  it('propagates a tax-identity error', () => {
    expect(
      parseMemberOperationForm(form({ unitIds: ['u1'], taxKind: 'individual', taxId: '123' })),
    ).toBe('CPF inválido')
  })
})

describe('parseServiceCommissions (#158)', () => {
  it('blank values keep the service commission', () => {
    expect(
      parseServiceCommissions(
        form({ 'serviceCommissionKind:s1': 'percentage', 'serviceCommissionValue:s1': ' ' }),
        ['s1'],
      ),
    ).toEqual([])
  })

  it('parses a percentage and a fixed amount per service', () => {
    expect(
      parseServiceCommissions(
        form({
          'serviceCommissionKind:s1': 'percentage',
          'serviceCommissionValue:s1': '60',
          'serviceCommissionKind:s2': 'fixed',
          'serviceCommissionValue:s2': '15,50',
        }),
        ['s1', 's2'],
      ),
    ).toEqual([
      { serviceId: 's1', commission: { kind: 'percentage', value: 60 } },
      { serviceId: 's2', commission: { kind: 'fixed', value: 1550 } },
    ])
  })

  it('ignores services the professional no longer performs', () => {
    expect(
      parseServiceCommissions(
        form({ 'serviceCommissionKind:gone': 'percentage', 'serviceCommissionValue:gone': '60' }),
        [],
      ),
    ).toEqual([])
  })

  it.each([
    ['percentage', '120'],
    ['percentage', '40,5'],
    ['percentage', 'abc'],
    ['fixed', 'abc'],
    ['other', '10'],
  ])('refuses %s %s', (kind, value) => {
    expect(
      typeof parseServiceCommissions(
        form({ 'serviceCommissionKind:s1': kind, 'serviceCommissionValue:s1': value }),
        ['s1'],
      ),
    ).toBe('string')
  })

  it('the member form carries them', () => {
    expect(
      asPayload(
        parseMemberOperationForm(
          form({
            unitIds: ['u1'],
            catalogServiceIds: ['s1'],
            'serviceCommissionKind:s1': 'percentage',
            'serviceCommissionValue:s1': '55',
          }),
        ),
      ).serviceCommissions,
    ).toEqual([{ serviceId: 's1', commission: { kind: 'percentage', value: 55 } }])
  })

  it('a bad rule fails the member form', () => {
    expect(
      typeof parseMemberOperationForm(
        form({
          unitIds: ['u1'],
          catalogServiceIds: ['s1'],
          'serviceCommissionKind:s1': 'percentage',
          'serviceCommissionValue:s1': '101',
        }),
      ),
    ).toBe('string')
  })
})
