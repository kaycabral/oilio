import type { MemberOperation } from '@/domain'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { eligibleProfessionals, ServiceProfessionalsField } from './ServiceProfessionalsField'

function pro(id: string, name: string, unitIds: string[]): MemberOperation {
  return {
    id,
    orgId: 'org',
    userId: `user-${id}`,
    name,
    mobile: '',
    email: null,
    taxIdentity: null,
    defaultCommission: null,
    unitIds,
    catalogServiceIds: [],
    operationalStatus: 'operational',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

const ANA = pro('a', 'Ana', ['u1'])
const BIA = pro('b', 'Bia', ['u2'])

describe('eligibleProfessionals', () => {
  it('mantém só quem atende em alguma das unidades escolhidas', () => {
    expect(eligibleProfessionals([ANA, BIA], new Set(['u1']))).toEqual([ANA])
    expect(eligibleProfessionals([ANA, BIA], new Set(['u1', 'u2']))).toEqual([ANA, BIA])
    expect(eligibleProfessionals([ANA, BIA], new Set())).toEqual([])
  })
})

describe('ServiceProfessionalsField', () => {
  it('envia só os selecionados elegíveis no form', () => {
    render(
      <form aria-label="Item">
        <ServiceProfessionalsField
          memberOperations={[ANA, BIA]}
          unitIds={new Set(['u1'])}
          selected={new Set(['a', 'b'])}
          onChange={vi.fn()}
        />
      </form>,
    )
    const form = screen.getByRole('form', { name: 'Item' })
    if (!(form instanceof HTMLFormElement)) throw new Error('form not rendered')
    const data = new FormData(form)
    expect(data.getAll('memberOperationIds')).toEqual(['a'])
    expect(data.get('memberOperationsField')).toBe('on')
    expect(screen.getByRole('combobox', { name: 'Profissionais que executam' })).toHaveValue('Ana')
  })

  it('explica quando ninguém atende nas unidades escolhidas', () => {
    render(
      <ServiceProfessionalsField
        memberOperations={[BIA]}
        unitIds={new Set(['u1'])}
        selected={new Set()}
        onChange={vi.fn()}
      />,
    )
    expect(screen.getByText('Nenhum profissional atende nas unidades escolhidas.')).toBeVisible()
  })
})
