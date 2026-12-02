import { toRoute } from '@/shared/routes'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { RowActions } from './RowActions'

const push = vi.fn<(href: string) => void>()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))

describe('RowActions', () => {
  it('renders nothing when there are no actions', () => {
    render(<RowActions actions={[]} />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('renders a ⋯ trigger with the row-specific accessible name', () => {
    render(
      <RowActions
        label="Ações de Maria"
        actions={[{ kind: 'link', label: 'Editar', href: toRoute('/customers/c1') }]}
      />,
    )
    expect(screen.getByRole('button', { name: 'Ações de Maria' })).toBeInTheDocument()
  })

  it('mounts the shared confirm dialog plumbing for a delete action', () => {
    render(
      <RowActions
        actions={[
          {
            kind: 'delete',
            action: () => Promise.resolve({ ok: true } as const),
            title: 'Excluir item?',
            description: 'Some descrição.',
          },
        ]}
      />,
    )
    expect(screen.getByRole('button', { name: 'Ações' })).toBeInTheDocument()
    expect(screen.queryByText('Excluir item?')).not.toBeInTheDocument()
  })
})

describe('RowActions on phones', () => {
  beforeEach(() => {
    push.mockClear()
    vi.stubGlobal('innerWidth', 390)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('opens an action sheet and runs each kind of action', async () => {
    const user = userEvent.setup()
    const onArchive = vi.fn()
    render(
      <RowActions
        label="Ações de Maria"
        actions={[
          { kind: 'link', label: 'Editar', href: toRoute('/customers/c1') },
          { kind: 'button', label: 'Arquivar', onClick: onArchive },
          {
            kind: 'delete',
            action: () => Promise.resolve({ ok: true } as const),
            title: 'Excluir Maria?',
            description: 'Some descrição.',
          },
        ]}
      />,
    )

    const trigger = await screen.findByRole('button', { name: 'Ações de Maria' })
    await user.click(trigger)
    await user.click(await screen.findByRole('button', { name: 'Editar' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/customers/c1'))

    await user.click(trigger)
    await user.click(await screen.findByRole('button', { name: 'Arquivar' }))
    await waitFor(() => expect(onArchive).toHaveBeenCalled())

    await user.click(trigger)
    await user.click(await screen.findByRole('button', { name: 'Excluir' }))
    expect(await screen.findByText('Excluir Maria?')).toBeInTheDocument()
  })
})
