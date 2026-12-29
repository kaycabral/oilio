import { EMPTY_ADDRESS } from '@/domain'
import { describe, expect, it } from 'vitest'
import { buildPrintedSaleHtml, formatStoreAddress, type PrintedSale } from './printed-sale'

const address = {
  postalCode: '64000000',
  state: 'PI',
  city: 'Teresina',
  neighborhood: 'Centro',
  street: 'Rua das Flores',
  number: '120',
  complement: null,
}

const quote: PrintedSale = {
  payments: null,
  closedAt: null,
  cnpj: '11222333000181',
  storeName: 'Depósito Alfa',
  unitName: 'Matriz',
  address,
  phone: '5586999887766',
  logoUrl: 'https://cdn.example.com/logo.png',
  receiptLogoUrl: null,
  number: 154,
  customerName: 'José Pereira',
  printedAt: new Date('2026-12-29T18:30:00Z'),
  timeZone: 'America/Sao_Paulo',
  lines: [
    {
      name: 'Areia média',
      quantity: 2.5,
      measureUnit: 'm3',
      unitPriceCents: 18000,
      totalCents: 45000,
    },
  ],
  subtotalCents: 45000,
  discountCents: 4500,
  discountPercent: 10,
  totalCents: 40500,
}

function printed(overrides: Partial<PrintedSale> = {}): string {
  return buildPrintedSaleHtml({ ...quote, ...overrides }).replace(/[\u00a0\u202f]/g, ' ')
}

describe('formatStoreAddress', () => {
  it('skips the parts the store did not fill in', () => {
    expect(formatStoreAddress(address)).toBe(
      'Rua das Flores, 120 · Centro · Teresina – PI · CEP 64000-000',
    )
    expect(formatStoreAddress(EMPTY_ADDRESS)).toBe('')
  })
})

describe('buildPrintedSaleHtml', () => {
  it('shows the store, the customer, the lines and the totals', () => {
    const html = printed()
    for (const text of [
      'Depósito Alfa',
      'Matriz',
      'CNPJ 11.222.333/0001-81',
      '(86) 99988-7766',
      'Orçamento #154',
      'Cliente: José Pereira',
      'Areia média',
      'R$ 180,00',
      'Desconto (10%)',
      '-R$ 45,00',
      'R$ 405,00',
    ]) {
      expect(html).toContain(text)
    }
  })

  it('dates the paper when it is printed, in the store timezone', () => {
    expect(printed()).toMatch(/Impresso em 29\/12\/2026,? 15:30/)
  })

  it('says it is not a fiscal document', () => {
    expect(printed()).toContain('Orçamento, sem valor fiscal. Valores sujeitos a alteração.')
  })

  it('leaves out what the sale does not have', () => {
    const html = printed({
      unitName: 'Depósito Alfa',
      address: EMPTY_ADDRESS,
      phone: '',
      cnpj: null,
      logoUrl: null,
      number: undefined,
      customerName: null,
      discountCents: 0,
      discountPercent: null,
    })
    for (const text of [
      'Cliente:',
      'Subtotal',
      'Desconto',
      '<img',
      'Matriz',
      'CEP',
      'CNPJ',
      'Forma de pagamento',
      '#1',
    ]) {
      expect(html).not.toContain(text)
    }
  })

  it('uses the receipt logo on the roll when there is one', () => {
    expect(printed()).toContain('class="logo-narrow" src="https://cdn.example.com/logo.png"')
    expect(printed({ receiptLogoUrl: 'https://cdn.example.com/bw.png' })).toContain(
      'class="logo-narrow" src="https://cdn.example.com/bw.png"',
    )
  })

  it('escapes what people typed', () => {
    const html = printed({
      customerName: '<script>alert("x")</script>',
      storeName: "D'Ávila & Cia",
    })
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('D&#39;Ávila &amp; Cia')
  })

  it('prints a closed sale as a receipt with how it was paid', () => {
    const html = printed({
      closedAt: new Date('2026-12-28T13:05:00Z'),
      payments: [
        { method: 'cash', amountCents: 10000 },
        { method: 'pix', amountCents: 30500 },
      ],
    })
    expect(html).toContain('Recibo #154')
    expect(html).toMatch(/Venda em 28\/12\/2026,? 10:05/)
    expect(html).toMatch(/Dinheiro<\/span><span>R\$ 100,00/)
    expect(html).toMatch(/Pix<\/span><span>R\$ 305,00/i)
    expect(html).toContain('Recibo, sem valor fiscal. Não substitui a nota fiscal.')
    expect(html).not.toContain('Orçamento')
    expect(html).not.toContain('Valores sujeitos')
  })
})
