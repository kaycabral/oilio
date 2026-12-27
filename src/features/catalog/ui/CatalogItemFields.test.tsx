import type { Category } from '@/domain'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  CatalogNameField,
  CategoryPicker,
  PriceAndKindFields,
  VisibilityFieldset,
} from './CatalogItemFields'
import { CommissionFieldset } from './CommissionFieldset'
import { ProductBarcodeField } from './ProductBarcodeField'

describe('CatalogNameField', () => {
  it('idle: editável e required', () => {
    render(
      <CatalogNameField
        defaultName=""
        lockedValue={null}
        readOnly={false}
        required
        isContribution={false}
      />,
    )
    const name = screen.getByLabelText(/nome/i)
    expect(name).toHaveAttribute('name', 'name')
    expect(name).toBeRequired()
    expect(name).not.toHaveAttribute('readonly')
  })

  it('hit: preenchido da base e read-only (AC-02)', () => {
    render(
      <CatalogNameField
        defaultName=""
        lockedValue="Café torrado 500g"
        readOnly
        required={false}
        isContribution={false}
      />,
    )
    const name = screen.getByLabelText(/nome/i)
    expect(name).toHaveValue('Café torrado 500g')
    expect(name).toHaveAttribute('readonly')
  })

  it('miss: mostra a dica de contribuição (AC-03)', () => {
    render(
      <CatalogNameField
        defaultName=""
        lockedValue={null}
        readOnly={false}
        required
        isContribution
      />,
    )
    expect(screen.getByText(/dê um nome a este produto/i)).toBeInTheDocument()
  })

  it('preenchido por nome: oferece "Trocar produto" pra reverter (AC-06)', () => {
    const onClearFill = vi.fn()
    render(
      <CatalogNameField
        defaultName=""
        lockedValue="Leite Ninho 400g"
        readOnly
        required={false}
        isContribution={false}
        onClearFill={onClearFill}
      />,
    )
    const trocar = screen.getByRole('button', { name: /trocar produto/i })
    fireEvent.click(trocar)
    expect(onClearFill).toHaveBeenCalledTimes(1)
  })

  it('preenchido por código: NÃO mostra "Trocar produto" (revert é pelo campo de código)', () => {
    render(
      <CatalogNameField
        defaultName=""
        lockedValue="Leite Ninho 400g"
        readOnly
        required={false}
        isContribution={false}
      />,
    )
    expect(screen.queryByRole('button', { name: /trocar produto/i })).not.toBeInTheDocument()
  })
})

describe('CategoryPicker', () => {
  const categories: Category[] = [
    {
      id: 'c1',
      orgId: 't1',
      name: 'Bebidas',
      icon: null,
      color: null,
      active: true,
      unitIds: ['u1'],
      archivedAt: null,
      createdAt: '2026-06-20T00:00:00.000Z',
      updatedAt: '2026-06-20T00:00:00.000Z',
    },
  ]

  it('mostra "Sem categoria" quando nenhuma está selecionada', () => {
    render(<CategoryPicker categories={categories} initialCategoryId={null} />)
    expect(screen.getByText(/sem categoria/i)).toBeInTheDocument()
  })

  it('pré-seleciona a categoria ao editar', () => {
    render(<CategoryPicker categories={categories} initialCategoryId="c1" />)
    expect(screen.getByText('Bebidas')).toBeInTheDocument()
  })

  it('avisa quando não há categorias', () => {
    render(<CategoryPicker categories={[]} initialCategoryId={null} />)
    expect(screen.getByText(/nenhuma categoria cadastrada/i)).toBeInTheDocument()
  })
})

describe('CommissionFieldset', () => {
  it('none por padrão esconde o campo de valor', () => {
    render(<CommissionFieldset commission={null} />)
    expect(screen.queryByLabelText(/percentual \(%\)|valor \(r\$\)/i)).not.toBeInTheDocument()
  })

  it('mostra o valor ao escolher percentual', () => {
    render(<CommissionFieldset commission={null} />)
    fireEvent.click(screen.getByLabelText(/percentual/i))
    expect(screen.getByLabelText(/percentual \(%\)/i)).toBeRequired()
  })

  it('pré-seleciona a comissão fixa existente', () => {
    render(<CommissionFieldset commission={{ kind: 'fixed', value: 1250 }} />)
    expect(screen.getByLabelText(/valor \(r\$\)/i)).toHaveValue('12,50')
  })

  it('um serviço não oferece o mínimo da comissão', () => {
    render(<CommissionFieldset commission={{ kind: 'percentage', value: 10 }} />)
    expect(screen.queryByLabelText(/comissão só a partir de/i)).not.toBeInTheDocument()
  })

  it('um produto oferece o mínimo opcional, pré-preenchido e explicado (#174)', () => {
    render(
      <CommissionFieldset
        commission={{ kind: 'percentage', value: 10 }}
        minTotal={{ cents: 5000 }}
      />,
    )
    const field = screen.getByLabelText(/comissão só a partir de/i)
    expect(field).toHaveValue('50,00')
    expect(field).not.toBeRequired()
    expect(field).toHaveAccessibleDescription(/abaixo desse valor/i)
  })

  it('sem comissão o mínimo some', () => {
    render(<CommissionFieldset commission={null} minTotal={{ cents: 5000 }} />)
    expect(screen.queryByLabelText(/comissão só a partir de/i)).not.toBeInTheDocument()
  })
})

describe('VisibilityFieldset', () => {
  it('rende os três toggles com seus defaults', () => {
    render(
      <VisibilityFieldset
        activeLabel="Ativo (disponível para venda)"
        activeDefault
        publicVisibleDefault={false}
        priceOnRequestDefault={false}
      />,
    )
    expect(screen.getByText(/ativo \(disponível para venda\)/i)).toBeInTheDocument()
    expect(screen.getByText(/exibir no catálogo público/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/sob consulta/i)).toBeInTheDocument()
  })
})

describe('ProductBarcodeField', () => {
  it('mostra o GTIN formatado, só leitura', () => {
    render(<ProductBarcodeField gtin14="07891234567895" />)
    const barcode = screen.getByLabelText(/código de barras/i)
    expect(barcode).toHaveValue('7891234567895')
    expect(barcode).toHaveAttribute('readonly')
    expect(barcode).not.toHaveAttribute('name')
  })
})

describe('PriceAndKindFields', () => {
  it('"Vendido por" travado pela base: só leitura e enviado escondido', () => {
    render(
      <form aria-label="item">
        <PriceAndKindFields
          isService={false}
          durationDefault={30}
          stockDefault={0}
          measureUnitDefault="kg"
          measureUnitLocked
          initialPrice=""
        />
      </form>,
    )
    const form = screen.getByRole('form', { name: 'item' })
    if (!(form instanceof HTMLFormElement)) throw new Error('form expected')
    expect(screen.getByLabelText(/vendido por/i)).toHaveAttribute('readonly')
    expect(screen.getByText(/definido pela base de produtos/i)).toBeInTheDocument()
    expect(new FormData(form).get('measureUnit')).toBe('kg')
  })

  it('"Vendido por" livre sem trava', () => {
    render(
      <PriceAndKindFields
        isService={false}
        durationDefault={30}
        stockDefault={0}
        initialPrice=""
      />,
    )
    expect(screen.getByLabelText(/vendido por/i)).not.toHaveAttribute('readonly')
    expect(screen.queryByText(/definido pela base de produtos/i)).not.toBeInTheDocument()
  })
})
