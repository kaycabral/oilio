import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { type FilterMenuChoice, FiltersMenu } from './filters-menu'

function statusChoice(value: string, onChange = vi.fn()): FilterMenuChoice {
  return {
    key: 'status',
    label: 'Status',
    allLabel: 'Todas',
    value,
    onChange,
    options: [
      { value: 'open', label: 'Abertas' },
      { value: 'closed', label: 'Fechadas' },
    ],
  }
}

describe('FiltersMenu', () => {
  it('names the trigger plainly when no filter is applied', () => {
    render(<FiltersMenu choices={[statusChoice('all')]} onClear={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Filtros' })).toBeInTheDocument()
  })

  it('counts the applied filters in the trigger name', () => {
    render(<FiltersMenu choices={[statusChoice('open')]} onClear={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Filtros (1)' })).toBeInTheDocument()
  })

  it('shows each filter with its current value and picks an option', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<FiltersMenu choices={[statusChoice('closed', onChange)]} onClear={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Filtros (1)' }))
    const row = screen.getByRole('menuitem', { name: /Status/ })
    expect(row).toHaveTextContent('Fechadas')

    await user.click(row)
    await user.click(screen.getByRole('menuitemradio', { name: 'Abertas' }))
    expect(onChange).toHaveBeenCalledWith('open')
  })

  it('clears the filters from the menu', async () => {
    const user = userEvent.setup()
    const onClear = vi.fn()
    render(<FiltersMenu choices={[statusChoice('open')]} onClear={onClear} />)

    await user.click(screen.getByRole('button', { name: 'Filtros (1)' }))
    await user.click(screen.getByRole('menuitem', { name: 'Limpar filtros' }))
    expect(onClear).toHaveBeenCalled()
  })

  it('disables clearing when nothing is applied', async () => {
    const user = userEvent.setup()
    render(<FiltersMenu choices={[statusChoice('all')]} onClear={vi.fn()} />)

    await user.click(screen.getByRole('button', { name: 'Filtros' }))
    expect(screen.getByRole('menuitem', { name: 'Limpar filtros' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })
})
