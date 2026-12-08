import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OrgUnitSettings } from './org-unit-settings'

const NAMES = ['Centro', 'Aldeota', 'Meireles', 'Benfica', 'Fátima', 'Cocó', 'Papicu', 'Varjota']

const setActiveUnit = vi.fn(() => Promise.resolve())
const setActiveOrg = vi.fn(() => Promise.resolve())
let ctx: Record<string, unknown> = {}

vi.mock('@/shared/org/org-context', () => ({
  useOrg: () => ctx,
  useCapability: () => true,
}))

vi.mock('@/features/billing/ui/use-upgrade-checkout', () => ({
  useUpgradeCheckout: () => ({ upgrade: vi.fn() }),
}))

function orgContext(unitCount: number) {
  const units = NAMES.slice(0, unitCount).map((name, i) => ({ id: `u${i}`, name }))
  const orgs = [
    { id: 'o1', name: 'Barbearia do Zé' },
    { id: 'o2', name: 'Zé Tattoo Studio' },
  ]
  return {
    org: orgs[0],
    orgs,
    units,
    activeUnitId: 'u0',
    unitLocked: false,
    unitBilling: { u2: 'due' },
    membership: { role: 'owner', unitIds: null, permissions: { canManageBilling: true } },
    setActiveUnit,
    setActiveOrg,
  }
}

describe('OrgUnitSettings', () => {
  beforeEach(() => {
    window.localStorage.clear()
    setActiveUnit.mockClear()
    setActiveOrg.mockClear()
  })

  it('lista as unidades do negócio atual, marca a ativa e a pendente, e troca fechando', async () => {
    ctx = orgContext(3)
    const onSwitched = vi.fn()
    render(<OrgUnitSettings onSwitched={onSwitched} />)
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Centro/ })).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('img', { name: 'Pagamento pendente' })).toBeInTheDocument()

    await userEvent.setup().click(screen.getByRole('button', { name: /Aldeota/ }))
    expect(setActiveUnit).toHaveBeenCalledWith('u1')
    expect(onSwitched).toHaveBeenCalled()
  })

  it('acima de 5 unidades oferece busca que ignora acento', async () => {
    ctx = orgContext(8)
    render(<OrgUnitSettings onSwitched={vi.fn()} />)
    const user = userEvent.setup()
    await user.type(screen.getByRole('searchbox', { name: 'Buscar unidade' }), 'coco')
    expect(screen.getByRole('button', { name: /Cocó/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Aldeota/ })).not.toBeInTheDocument()
  })

  it('troca de negócio pela lista de negócios', async () => {
    ctx = orgContext(2)
    const onSwitched = vi.fn()
    render(<OrgUnitSettings onSwitched={onSwitched} />)
    await userEvent.setup().click(screen.getByRole('button', { name: /Zé Tattoo Studio/ }))
    expect(setActiveOrg).toHaveBeenCalledWith('o2')
    expect(onSwitched).toHaveBeenCalled()
  })
})
