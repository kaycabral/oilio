import { assertEquals, assertThrows } from '@std/assert'
import {
  InvoiceInputError,
  productDiscounts,
  type Reservation,
  type ReservedItem,
  toConsumerInvoice,
} from './invoice.ts'

const cement: ReservedItem = {
  kind: 'product',
  refId: 'cimento',
  name: 'Cimento CP II 50kg',
  quantity: 2,
  measureUnit: 'sc',
  unitPriceCents: 3990,
  sku: 'CIM50',
  gtin14: '07891234567895',
  ncm: '25232910',
  cest: null,
}

const service: ReservedItem = {
  ...cement,
  kind: 'service',
  refId: 'frete',
  name: 'Entrega',
  quantity: 1,
  unitPriceCents: 2020,
  sku: null,
  gtin14: null,
  ncm: null,
}

const reservation: Reservation = {
  documentId: 'doc',
  pendingAccessKey: null,
  environment: 'homologation',
  series: 1,
  number: 7,
  buyerTaxId: '12345678909',
  unit: {
    id: 'unit-a',
    name: 'TJ Construções',
    address: {
      postalCode: '69005-000',
      state: 'am',
      city: 'Manaus',
      neighborhood: 'Centro',
      street: 'Rua A',
      number: null,
      complement: null,
    },
    fiscal: { taxId: '11.222.333/0001-81', companyProfile: { taxRegime: 'simples_nacional' } },
    taxIdentity: { legalName: 'TJ CONSTRUCOES LTDA', tradeName: 'TJ Construções' },
  },
  settings: {
    stateRegistration: '053456789',
    cityIbgeCode: '1302603',
    cscId: null,
    defaultCfop: '5102',
    defaultCsosn: '102',
    defaultPisCofinsCst: '49',
  },
  order: {
    id: 'ord',
    closedAt: '2026-12-08T14:00:00Z',
    paymentMethod: 'pix',
    discountCents: 1000,
    subtotalCents: 10000,
    items: [cement, service],
  },
}

Deno.test("maps a closed order's products to the NFC-e input", () => {
  const invoice = toConsumerInvoice(reservation, new Date('2026-12-08T14:00:00Z'))
  assertEquals(invoice.issuer.cnpj, '11222333000181')
  assertEquals(invoice.issuer.taxRegime, 1)
  assertEquals(invoice.issuer.address.number, 'S/N')
  assertEquals(invoice.issuer.address.postalCode, '69005000')
  assertEquals(invoice.issuer.address.state, 'AM')
  assertEquals(invoice.items.length, 1)
  assertEquals(invoice.items[0].gtin, '7891234567895')
  assertEquals(invoice.items[0].unit, 'SC')
  assertEquals(invoice.items[0].discountCents, 798)
  assertEquals(invoice.payments, [{ method: '17', amountCents: 7182 }])
  assertEquals(invoice.buyer, { taxId: '12345678909' })
})

Deno.test('shares the order discount exactly across products', () => {
  const items = [
    { ...cement, quantity: 1, unitPriceCents: 333 },
    { ...cement, quantity: 1, unitPriceCents: 333 },
    { ...cement, quantity: 1, unitPriceCents: 334 },
  ]
  const shares = productDiscounts(items, 100, 1000)
  assertEquals(
    shares.reduce((a, b) => a + b, 0),
    100,
  )
  assertEquals(productDiscounts(items, 0, 1000), [0, 0, 0])
})

Deno.test('refuses what an NFC-e cannot carry', () => {
  const at = new Date()
  assertThrows(
    () =>
      toConsumerInvoice(
        {
          ...reservation,
          unit: {
            ...reservation.unit,
            fiscal: { ...reservation.unit.fiscal, companyProfile: { taxRegime: 'other' } },
          },
        },
        at,
      ),
    InvoiceInputError,
    'tax_regime_not_supported',
  )
  assertThrows(
    () =>
      toConsumerInvoice({ ...reservation, order: { ...reservation.order, items: [service] } }, at),
    InvoiceInputError,
    'no_products',
  )
  assertThrows(
    () =>
      toConsumerInvoice(
        { ...reservation, order: { ...reservation.order, paymentMethod: null } },
        at,
      ),
    InvoiceInputError,
    'payment_method_missing',
  )
})
