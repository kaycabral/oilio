import type { NotificationView } from '@/features/notifications/core/notification-list'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { NotificationsList } from './NotificationsList'

const replace = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/notifications',
  useSearchParams: () => new URLSearchParams(),
}))

function notification(overrides: Partial<NotificationView>): NotificationView {
  return {
    id: 'n1',
    type: 'birthday',
    customerId: null,
    subscriptionId: null,
    payload: {},
    createdAt: '2026-11-30T12:00:00.000Z',
    readAt: null,
    dispatchedAt: null,
    unitId: 'u1',
    source: 'cron',
    ...overrides,
  }
}

describe('NotificationsList', () => {
  beforeEach(() => replace.mockReset())

  it('shows each notification as a row with its type, source and unread badge', () => {
    render(
      <NotificationsList
        activeType=""
        notifications={[
          notification({ id: 'n1', type: 'birthday' }),
          notification({ id: 'n2', type: 'subscription_expired', readAt: '2026-11-30T13:00:00Z' }),
        ]}
      />,
    )
    expect(screen.getByText('Aniversário')).toBeInTheDocument()
    expect(screen.getByText('Vencida')).toBeInTheDocument()
    expect(screen.getAllByText('nova')).toHaveLength(1)
    expect(screen.getAllByText(/· cron$/)).toHaveLength(2)
  })

  it('shows the empty state when there is nothing to show', () => {
    render(<NotificationsList activeType="" notifications={[]} />)
    expect(screen.getByText('Nenhuma notificação encontrada')).toBeInTheDocument()
  })

  it('filters by type through the URL', async () => {
    const user = userEvent.setup()
    render(<NotificationsList activeType="" notifications={[notification({})]} />)

    await user.click(screen.getByRole('button', { name: 'Filtros' }))
    await user.click(screen.getByRole('menuitem', { name: /Tipo/ }))
    await user.click(screen.getByRole('menuitemradio', { name: 'Vencida' }))
    expect(replace).toHaveBeenCalledWith('/notifications?type=subscription_expired')
  })
})
