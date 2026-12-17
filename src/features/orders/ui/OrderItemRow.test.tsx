import type { ItemCommission, OrderCoverage } from '@/domain'
import type { DraftItem } from '@/features/orders/core/order-draft'
import type { OrgMember } from '@/shared/org/membership'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { OrderItemRow } from './OrderItemRow'

const member: OrgMember = {
  userId: 'u1',
  name: 'Zé Barbeiro',
  role: 'member_operator',
  accessUnitIds: null,
}

function buildItem(coverage: OrderCoverage): DraftItem {
  return {
    key: 'item-1',
    persistedId: 'item-1',
    refId: 'seed-svc-corte',
    name: 'Corte',
    kind: 'service',
    quantity: 1,
    unitPriceCents: 4500,
    commission: { kind: 'percentage', value: 50 },
    attributedUserId: 'u1',
    coverage,
  }
}

function renderRow(
  item: DraftItem,
  subscriptionCoverage: { remaining: number | null } | null = null,
  commission: ItemCommission | null = { rule: { kind: 'percentage', value: 50 }, source: 'item' },
): void {
  render(
    <OrderItemRow
      item={item}
      members={[member]}
      memberByUserId={{ u1: member }}
      editable={false}
      subscriptionCoverage={subscriptionCoverage}
      commission={commission}
      onRemove={vi.fn()}
      onChange={vi.fn()}
    />,
  )
}

describe('OrderItemRow — commission visibility vs coverage (#1328)', () => {
  it('shows the commission for a sale item (paga, gera comissão)', () => {
    renderRow(buildItem('sale'))
    expect(screen.getByText(/comissão 50%/i)).toBeInTheDocument()
  })

  it('says when the commission is the professional own rule (#158)', () => {
    renderRow(buildItem('sale'), null, {
      rule: { kind: 'percentage', value: 60 },
      source: 'member',
    })
    expect(screen.getByText(/comissão 60% do profissional/i)).toBeInTheDocument()
  })

  it('hides the commission for an item covered by the plan (não gera comissão)', () => {
    renderRow(buildItem('subscription'))
    expect(screen.queryByText(/comissão/i)).not.toBeInTheDocument()
    expect(screen.getByText(/consumo do plano/i)).toBeInTheDocument()
  })
})

describe('OrderItemRow — service charged apart from the plan', () => {
  it('notes a subscriber service sold outside the plan', () => {
    renderRow(buildItem('sale'), { remaining: 2 })
    expect(screen.getByText(/cobrado à parte do plano/i)).toBeInTheDocument()
  })

  it('says nothing for customers without a plan', () => {
    renderRow(buildItem('sale'))
    expect(screen.queryByText(/cobrado à parte/i)).not.toBeInTheDocument()
  })
})
