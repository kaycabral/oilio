import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { filterOptions, SearchCombobox, type SearchComboboxOption } from './search-combobox'

const OPTIONS: SearchComboboxOption[] = [
  { value: 'c1', label: 'João Araújo', detail: '(11) 99999-0001', keywords: ['5511999990001'] },
  { value: 'c2', label: 'Maria Souza', detail: '(11) 98888-0002', keywords: ['5511988880002'] },
  { value: 'c3', label: 'José Maria', detail: '(21) 97777-0003', keywords: ['5521977770003'] },
]

describe('filterOptions', () => {
  it('matches every word ignoring accents and case', () => {
    expect(filterOptions(OPTIONS, 'joao').map((o) => o.value)).toEqual(['c1'])
    expect(filterOptions(OPTIONS, 'MARIA').map((o) => o.value)).toEqual(['c2', 'c3'])
    expect(filterOptions(OPTIONS, 'maria jose').map((o) => o.value)).toEqual(['c3'])
  })

  it('finds a customer by the digits of the phone', () => {
    expect(filterOptions(OPTIONS, '98888').map((o) => o.value)).toEqual(['c2'])
    expect(filterOptions(OPTIONS, '(21) 97777').map((o) => o.value)).toEqual(['c3'])
  })

  it('returns the first options up to the limit when the query is empty', () => {
    expect(filterOptions(OPTIONS, '  ', 2).map((o) => o.value)).toEqual(['c1', 'c2'])
  })
})

describe('SearchCombobox', () => {
  it('picks an option from the search and submits it under its name', () => {
    const onValueChange = vi.fn()
    render(
      <SearchCombobox
        id="customer"
        name="customerId"
        options={OPTIONS}
        value=""
        onValueChange={onValueChange}
        placeholder="Buscar"
        searchPlaceholder="Nome ou celular"
        emptyLabel="Nada"
      />,
    )
    fireEvent.click(screen.getByRole('combobox'))
    fireEvent.change(screen.getByPlaceholderText('Nome ou celular'), {
      target: { value: 'souza' },
    })
    expect(screen.queryByText('João Araújo')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('Maria Souza'))
    expect(onValueChange).toHaveBeenCalledWith('c2')
  })

  it('offers to register what was typed', () => {
    const onCreate = vi.fn()
    render(
      <SearchCombobox
        name="customerId"
        options={OPTIONS}
        value=""
        onValueChange={vi.fn()}
        placeholder="Buscar"
        searchPlaceholder="Nome ou celular"
        emptyLabel="Nada"
        create={{ label: (q) => `Cadastrar "${q}"`, onCreate }}
      />,
    )
    fireEvent.click(screen.getByRole('combobox'))
    fireEvent.change(screen.getByPlaceholderText('Nome ou celular'), {
      target: { value: 'Pedro' },
    })
    fireEvent.click(screen.getByText('Cadastrar "Pedro"'))
    expect(onCreate).toHaveBeenCalledWith('Pedro')
  })
})
