import { IBS_CBS_RATES_2026, lineTotalCents } from '@cbrl/dfe'
import { assertEquals, assertThrows } from '@std/assert'
import { cement, reservation, service } from './fixtures_test_data.ts'
import {
  InvoiceInputError,
  productDiscounts,
  requiresCest,
  type Reservation,
  toConsumerInvoice,
} from './invoice.ts'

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
    { ...cement, quantity: 1, unitPriceCents: 333, totalCents: 333 },
    { ...cement, quantity: 1, unitPriceCents: 333, totalCents: 333 },
    { ...cement, quantity: 1, unitPriceCents: 334, totalCents: 334 },
  ]
  const shares = productDiscounts(items, 100, 1000)
  assertEquals(
    shares.reduce((a, b) => a + b, 0),
    100,
  )
  assertEquals(productDiscounts(items, 0, 1000), [0, 0, 0])
})

Deno.test('a fractional line is paid by what the sale charged, to the cent', () => {
  const items = [
    { ...cement, measureUnit: 'kg', quantity: 0.018, unitPriceCents: 1750, totalCents: 32 },
  ]
  const invoice = toConsumerInvoice(
    {
      ...reservation,
      order: { ...reservation.order, items, discountCents: 0, subtotalCents: 32 },
    },
    new Date('2026-12-08T14:00:00Z'),
  )
  assertEquals(invoice.payments, [{ method: '17', amountCents: 32 }])
})

Deno.test('a scale label is invoiced by its printed price, discount included', () => {
  const cheese = {
    ...cement,
    measureUnit: 'kg',
    quantity: 0.384,
    unitPriceCents: 12990,
    totalCents: 4990,
    labelTotalCents: 4990,
  }
  const at = new Date('2026-12-08T14:00:00Z')
  const order = { ...reservation.order, items: [cheese], discountCents: 0, subtotalCents: 4990 }
  const invoice = toConsumerInvoice({ ...reservation, order }, at)
  assertEquals(invoice.items[0].totalCents, 4990)
  assertEquals(invoice.payments, [{ method: '17', amountCents: 4990 }])
  const discounted = { ...reservation, order: { ...order, discountCents: 499 } }
  assertEquals(toConsumerInvoice(discounted, at).payments, [{ method: '17', amountCents: 4491 }])
})

Deno.test('a weighed line is worth on the note what it is worth on the sale', () => {
  for (let grams = 1; grams <= 3_000; grams += 7) {
    for (const price of [1, 50, 101, 999, 1750, 12990, 4_999_999]) {
      const sold = Number((BigInt(grams) * BigInt(price) * 2n + 1000n) / 2000n)
      assertEquals(lineTotalCents(grams / 1000, price), sold)
    }
  }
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
            fiscal: { ...reservation.unit.fiscal, companyProfile: {} },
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

Deno.test('regular regime: the derived taxation of each item, with IBS/CBS', () => {
  const regular: Reservation = {
    ...reservation,
    unit: {
      ...reservation.unit,
      fiscal: { ...reservation.unit.fiscal, companyProfile: { taxRegime: 'other' } },
    },
    order: {
      ...reservation.order,
      items: [
        {
          ...cement,
          fiscal: {
            ...cement.fiscal,
            icms: { code: '00', rate: 20 },
            pisCofins: { cst: '01', pisRate: 1.65, cofinsRate: 7.6 },
          },
        },
        {
          ...cement,
          refId: 'tinta',
          cest: '2400100',
          fiscal: {
            ...cement.fiscal,
            origin: '1',
            cfop: '5405',
            icms: { code: '60' },
            pisCofins: { cst: '04' },
          },
        },
      ],
    },
  }
  const invoice = toConsumerInvoice(regular, new Date('2026-12-08T14:00:00Z'))
  assertEquals(invoice.issuer.taxRegime, 3)
  assertEquals(invoice.items[0].icms, { origin: 0, cst: '00', rate: 20 })
  assertEquals(invoice.items[0].pis, { cst: '01', rate: 1.65 })
  assertEquals(invoice.items[0].cofins, { cst: '01', rate: 7.6 })
  assertEquals(invoice.items[0].ibsCbs, {
    cst: '000',
    classification: '000001',
    rates: { state: 0.1, city: 0, cbs: 0.9 },
  })
  assertEquals(invoice.items[1].cfop, '5405')
  assertEquals(invoice.items[1].icms, { origin: 1, cst: '60' })
  assertEquals(invoice.items[1].pis, { cst: '04' })
})

Deno.test('Simples: IBS/CBS only when the unit opted in', () => {
  const plain = toConsumerInvoice(reservation, new Date())
  assertEquals(plain.items[0].ibsCbs, undefined)
  const opted = toConsumerInvoice(
    { ...reservation, settings: { ...reservation.settings, simplesIbsCbs: true } },
    new Date(),
  )
  assertEquals(opted.items[0].simplesActivity, '01')
  assertEquals(opted.items[0].ibsCbs, {
    cst: '000',
    classification: '000001',
    rates: IBS_CBS_RATES_2026,
    simples: { ibsRate: 0.1, cbsRate: 0.9 },
  })
})

Deno.test(
  'Simples with a CST that requires gIBSCBS sends it next to gTribSN (SEFAZ cStat 1022)',
  () => {
    const invoice = toConsumerInvoice(
      { ...reservation, settings: { ...reservation.settings, simplesIbsCbs: true } },
      new Date(),
    )
    assertEquals(invoice.items[0].ibsCbs?.rates, IBS_CBS_RATES_2026)
    assertEquals(invoice.items[0].ibsCbs?.simples, { ibsRate: 0.1, cbsRate: 0.9 })
  },
)

Deno.test('an item without the derived taxation is refused', () => {
  assertThrows(
    () =>
      toConsumerInvoice(
        {
          ...reservation,
          order: { ...reservation.order, items: [{ ...cement, fiscal: { origin: '0' } }] },
        },
        new Date(),
      ),
    InvoiceInputError,
    'item_without_taxation',
  )
})

Deno.test('the state registration must be valid for the state', () => {
  assertThrows(
    () =>
      toConsumerInvoice(
        { ...reservation, settings: { ...reservation.settings, stateRegistration: '053456780' } },
        new Date(),
      ),
    InvoiceInputError,
    'invalid_state_registration',
  )
})

Deno.test('above the threshold the buyer must be identified', () => {
  const anonymous = { ...reservation, buyerTaxId: null }
  const strict = { ...anonymous, settings: { ...anonymous.settings, buyerIdThresholdCents: 5000 } }
  assertThrows(() => toConsumerInvoice(strict, new Date()), InvoiceInputError, 'buyer_required')
  assertEquals(toConsumerInvoice(anonymous, new Date()).buyer, undefined)
})

Deno.test('the consumer is named only when the reservation brings the name', () => {
  assertEquals(toConsumerInvoice(reservation, new Date()).buyer, { taxId: '12345678909' })
  const named = { ...reservation, buyerName: 'Maria Silva' }
  assertEquals(toConsumerInvoice(named, new Date()).buyer, {
    taxId: '12345678909',
    name: 'Maria Silva',
  })
})

Deno.test('a box sold as one unit is taxed per unit', () => {
  const box = { ...cement, fiscal: { ...cement.fiscal, taxUnit: { unit: 'un', factor: 12 } } }
  const invoice = toConsumerInvoice(
    { ...reservation, order: { ...reservation.order, items: [box] } },
    new Date(),
  )
  assertEquals(invoice.items[0].taxUnit, { unit: 'UN', quantity: 24 })
})

Deno.test('MEI: IBS/CBS follows the Simples opt-in, since SEFAZ rejects CRT 4 without it', () => {
  const mei = {
    ...reservation,
    unit: {
      ...reservation.unit,
      fiscal: { ...reservation.unit.fiscal, companyProfile: { taxRegime: 'mei' } },
    },
    settings: { ...reservation.settings, simplesIbsCbs: true },
  }
  const invoice = toConsumerInvoice(mei, new Date())
  assertEquals(invoice.issuer.taxRegime, 4)
  assertEquals(invoice.items[0].simplesActivity, '01')
  assertEquals(invoice.items[0].ibsCbs?.simples, { ibsRate: 0.1, cbsRate: 0.9 })
})

Deno.test('the item code is the SKU, else the per-org code; never the id or the GTIN', () => {
  const issue = (sku: string | null) =>
    toConsumerInvoice(
      {
        ...reservation,
        order: {
          ...reservation.order,
          items: [{ ...cement, refId: '7f3c2a9e-1b4d-4c8a-9e2f-5a6b7c8d9e0f', sku }],
        },
      },
      new Date('2026-12-08T14:00:00Z'),
    ).items[0]

  assertEquals(issue('CIM50').code, 'CIM50')
  for (const sku of [null, '', '   ']) {
    const item = issue(sku)
    assertEquals(item.code, '000001')
    assertEquals(item.gtin, '7891234567895')
  }
})

Deno.test('cash: vPag is the amount received and vTroco the change', () => {
  const invoice = toConsumerInvoice(
    {
      ...reservation,
      order: { ...reservation.order, paymentMethod: 'cash', cashReceivedCents: 10000 },
    },
    new Date('2026-12-08T14:00:00Z'),
  )
  assertEquals(invoice.payments, [{ method: '01', amountCents: 10000 }])
  assertEquals(invoice.changeCents, 2818)
})

Deno.test(
  'split payment: one detPag per method, fitted to the products and with change on cash',
  () => {
    const invoice = toConsumerInvoice(
      {
        ...reservation,
        order: {
          ...reservation.order,
          paymentMethod: 'pix',
          payments: [
            { method: 'pix', amountCents: 5000 },
            { method: 'cash', amountCents: 4000 },
          ],
          cashReceivedCents: 5000,
          invoiceNote: ' Entregar na obra ',
        },
      },
      new Date('2026-12-08T14:00:00Z'),
    )
    assertEquals(invoice.payments, [
      { method: '17', amountCents: 5000 },
      { method: '01', amountCents: 5000 },
    ])
    assertEquals(invoice.changeCents, 2818)
    assertEquals(invoice.additionalInfo, 'Entregar na obra')
  },
)

Deno.test('no note, no change: plain single payment', () => {
  const invoice = toConsumerInvoice(reservation, new Date('2026-12-08T14:00:00Z'))
  assertEquals(invoice.changeCents, undefined)
  assertEquals(invoice.additionalInfo, undefined)
})

Deno.test('refuses an ICMS-ST item without CEST before transmitting', () => {
  const at = new Date('2026-12-08T14:00:00Z')
  const st = { ...cement, fiscal: { ...cement.fiscal, cfop: '5405', icms: { code: '500' } } }
  const sale = (item: typeof cement) => ({
    ...reservation,
    order: { ...reservation.order, items: [item] },
  })
  assertThrows(() => toConsumerInvoice(sale(st), at), InvoiceInputError, 'st_item_without_cest')
  const invoice = toConsumerInvoice(sale({ ...st, cest: '0500100' }), at)
  assertEquals(invoice.items[0].cest, '0500100')
  assertEquals(toConsumerInvoice(sale(cement), at).items[0].cest, undefined)
})

Deno.test('flags the ICMS-ST situations that need a CEST', () => {
  assertEquals(requiresCest({ origin: 0, csosn: '500' }), true)
  assertEquals(requiresCest({ origin: 0, csosn: '102' }), false)
  assertEquals(requiresCest({ origin: 0, cst: '60' }), true)
  assertEquals(requiresCest({ origin: 0, cst: '00', rate: 20 }), false)
})
