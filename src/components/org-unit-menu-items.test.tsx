import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@cbrl/design'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { OrgMenuProvider, OrgUnitMenuItems } from './org-unit-menu-items'

const NAMES = ['Centro', 'Aldeota', 'Meireles', 'Benfica', 'Fátima', 'Cocó', 'Papicu', 'Varjota']

const setActiveUnit = vi.fn(() => Promise.resolve())
const setActiveOrg = vi.fn(() => Promise.resolve())
let ctx: Record<string, unknown> = {}

const openSettings = vi.fn<(section: string) => void>()
const push = vi.fn<(href: string) => void>()
let pathname = '/agenda'

vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ push }),
}))

vi.mock('@/features/settings/ui/open-settings', () => ({
  openSettings: (section: string) => openSettings(section),
}))

vi.mock('@/features/company/ui/NewOrgDialog', () => ({
  NewOrgDialog: ({ onCreated }: { onCreated?: () => void }) => (
    <button type="button" onClick={() => onCreated?.()}>
      Criar negócio
    </button>
  ),
}))

vi.mock('@/shared/org/org-context', () => ({
  useOrg: () => ctx,
  useCapability: () => true,
}))

function orgContext(unitCount: number, orgCount = 1) {
  const units = NAMES.slice(0, unitCount).map((name, i) => ({ id: `u${i}`, name }))
  const orgs = [
    { id: 'o1', name: 'Barbearia do Zé' },
    { id: 'o2', name: 'Zé Tattoo Studio' },
  ].slice(0, orgCount)
  return {
    org: orgs[0],
    orgs,
    units,
    activeUnitId: 'u0',
    unitLocked: false,
    unitBilling: {},
    membership: { accessKind: 'owner', unitIds: null, permissions: {} },
    setActiveUnit,
    setActiveOrg,
  }
}

function renderMenu() {
  render(
    <DropdownMenu open>
      <DropdownMenuTrigger>Conta</DropdownMenuTrigger>
      <DropdownMenuContent>
        <OrgUnitMenuItems />
      </DropdownMenuContent>
    </DropdownMenu>,
  )
}

describe('OrgUnitMenuItems', () => {
  beforeEach(() => {
    window.localStorage.clear()
    setActiveUnit.mockClear()
    setActiveOrg.mockClear()
  })

  it('até 5 unidades lista todas direto no menu', () => {
    ctx = orgContext(3)
    renderMenu()
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(3)
    expect(screen.queryByRole('menuitem', { name: /Todas as unidades/ })).not.toBeInTheDocument()
  })

  it('com mais de 5 mostra 3 na lista rápida e busca as demais em "Todas as unidades"', async () => {
    const user = userEvent.setup()
    ctx = orgContext(8)
    renderMenu()
    expect(screen.getAllByRole('menuitemradio').map((el) => el.textContent)).toEqual([
      'Aldeota',
      'Benfica',
      'Centro',
    ])
    screen.getByRole('menuitem', { name: /Todas as unidades/ }).focus()
    await user.keyboard('{ArrowRight}')
    screen.getByRole('searchbox', { name: 'Buscar unidade' }).focus()
    await user.keyboard('fati')
    await user.click(screen.getByRole('menuitemradio', { name: 'Fátima' }))
    expect(setActiveUnit).toHaveBeenCalledWith('u4')
    expect(JSON.parse(window.localStorage.getItem('oilio:recent-units:o1') ?? '{}')).toEqual({
      shown: ['u1', 'u0', 'u4'],
      used: ['u4', 'u0'],
    })
  })

  it('troca de negócio pelo submenu ao lado', async () => {
    const user = userEvent.setup()
    ctx = orgContext(2, 2)
    renderMenu()
    screen.getByRole('menuitem', { name: /^Trocar negócio/ }).focus()
    await user.keyboard('{ArrowRight}')
    await user.click(screen.getByRole('menuitemradio', { name: /Zé Tattoo Studio/ }))
    expect(setActiveOrg).toHaveBeenCalledWith('o2')
  })
})

describe('OrgMenuProvider', () => {
  beforeEach(() => {
    openSettings.mockClear()
    push.mockClear()
    ctx = orgContext(1)
  })

  it('fora do host de configurações, o novo negócio abre Negócios navegando até o host', async () => {
    const user = userEvent.setup()
    pathname = '/agenda'
    render(<OrgMenuProvider>conteúdo</OrgMenuProvider>)
    await user.click(screen.getByRole('button', { name: 'Criar negócio' }))
    expect(push).toHaveBeenCalledWith('/orders#settings/organizations')
    expect(openSettings).not.toHaveBeenCalled()
  })

  it('já no host de configurações, o novo negócio abre Negócios no lugar', async () => {
    const user = userEvent.setup()
    pathname = '/orders'
    render(<OrgMenuProvider>conteúdo</OrgMenuProvider>)
    await user.click(screen.getByRole('button', { name: 'Criar negócio' }))
    expect(openSettings).toHaveBeenCalledWith('organizations')
    expect(push).not.toHaveBeenCalled()
  })
})
