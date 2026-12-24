import { createFakeSefaz, createTestCertificate, NfeClient, renderDanfeA4 } from '@cbrl/dfe'
import { assert, assertEquals, assertThrows } from '@std/assert'
import { type DestinationRate, difalAmounts } from './difal.ts'
import { InvoiceInputError } from './invoice.ts'
import {
  interstateRate,
  type NfeReservation,
  operationCfop,
  productDifal,
  type RecipientSnapshot,
  toInvoice,
} from './nfe_invoice.ts'

const company: RecipientSnapshot = {
  taxId: '11444777000161',
  name: 'Cliente Ltda',
  stateRegistration: '053456785',
  ieIndicator: 1,
  email: null,
  street: 'Rua B',
  number: '10',
  complement: null,
  district: 'Centro',
  cityIbgeCode: '1302603',
  cityName: 'Manaus',
  state: 'AM',
  postalCode: '69005000',
}

const SP: DestinationRate = { state: 'SP', internalRate: 18, fcpRate: 2, verified: true }

const person: RecipientSnapshot = {
  ...company,
  taxId: '12345678909',
  name: 'Maria Silva',
  stateRegistration: null,
  ieIndicator: 9,
  cityIbgeCode: '3550308',
  cityName: 'São Paulo',
  state: 'SP',
  postalCode: '01001000',
}

function reservation(overrides: Partial<NfeReservation> = {}): NfeReservation {
  return {
    documentId: 'doc',
    pendingAccessKey: null,
    environment: 'homologation',
    series: 1,
    number: 3,
    buyerTaxId: null,
    purpose: 'sale',
    returnsAccessKey: null,
    recipient: company,
    contingency: null,
    unit: {
      id: 'unit-a',
      name: 'Loja',
      address: {
        postalCode: '69005-000',
        state: 'AM',
        city: 'Manaus',
        neighborhood: 'Centro',
        street: 'Rua A',
        number: '1',
        complement: null,
      },
      fiscal: { taxId: '11.222.333/0001-81', companyProfile: { taxRegime: 'other' } },
      taxIdentity: { legalName: 'LOJA LTDA', tradeName: 'Loja' },
    },
    settings: {
      stateRegistration: '053456785',
      cityIbgeCode: '1302603',
      cscId: null,
      defaultCfop: '5102',
      defaultCsosn: '102',
      defaultPisCofinsCst: '49',
      defaultIcmsCst: '00',
      defaultIcmsRate: 20,
      defaultPisRate: 0,
      defaultCofinsRate: 0,
      defaultIbsCbsCst: '000',
      defaultIbsCbsClassification: '000001',
      simplesIbsCbs: false,
    },
    order: {
      id: 'ord-1',
      closedAt: '2026-12-09T15:00:00Z',
      paymentMethod: 'pix',
      discountCents: 0,
      subtotalCents: 3000,
      items: [
        {
          kind: 'product',
          refId: 'pomada',
          name: 'Pomada',
          quantity: 1,
          measureUnit: 'un',
          unitPriceCents: 3000,
          sku: 'POM',
          code: '000002',
          gtin14: null,
          ncm: '33059000',
          cest: null,
          fiscal: null,
        },
      ],
    },
    ...overrides,
  }
}

const NOW = new Date('2026-12-09T15:00:00Z')

Deno.test('interstate rate: imported 4%, south/southeast to others 7%, else 12%', () => {
  assertEquals(interstateRate('SP', 'AM', 1), 4)
  assertEquals(interstateRate('SP', 'AM', 0), 7)
  assertEquals(interstateRate('SP', 'ES', 0), 7)
  assertEquals(interstateRate('AM', 'SP', 0), 12)
  assertEquals(interstateRate('SP', 'RJ', 0), 12)
})

Deno.test('operation CFOP swaps the scope and returns come in', () => {
  assertEquals(operationCfop('5102', false, 'sale'), '5102')
  assertEquals(operationCfop('5405', true, 'sale'), '6405')
  assertEquals(operationCfop('5102', false, 'return'), '1202')
  assertEquals(operationCfop('5102', true, 'return'), '2202')
})

Deno.test('a sale inside the state keeps the CFOP and the internal rate', () => {
  const invoice = toInvoice(reservation(), NOW, null)
  assertEquals(invoice.recipient.taxId, '11444777000161')
  assertEquals(invoice.recipient.stateRegistrationIndicator, 1)
  assertEquals(invoice.items[0].cfop, '5102')
  assertEquals(invoice.items[0].icms, { origin: 0, cst: '00', rate: 20 })
  assertEquals(invoice.purpose, 1)
  assertEquals(invoice.finalConsumer, false)
})

Deno.test('a sale to a non-contributor in another state carries the official DIFAL', () => {
  const invoice = toInvoice(reservation({ recipient: person }), NOW, SP)
  assertEquals(invoice.items[0].cfop, '6102')
  assertEquals(invoice.items[0].icms, { origin: 0, cst: '00', rate: 12 })
  assertEquals(invoice.items[0].destinationIcms, {
    internalRate: 18,
    interstateRate: 12,
    fcpRate: 2,
  })
  assertEquals(invoice.finalConsumer, true)
})

Deno.test('DIFAL is refused while the destination rate is missing or not verified', () => {
  assertThrows(
    () => toInvoice(reservation({ recipient: person }), NOW, null),
    InvoiceInputError,
    'difal_unverified:SP',
  )
  assertThrows(
    () => toInvoice(reservation({ recipient: person }), NOW, { ...SP, verified: false }),
    InvoiceInputError,
    'difal_unverified:SP',
  )
  assertThrows(
    () => toInvoice(reservation({ recipient: person }), NOW, { ...SP, state: 'RJ' }),
    InvoiceInputError,
    'difal_unverified:SP',
  )
  assertEquals(toInvoice(reservation(), NOW, null).items[0].cfop, '5102')
  assertEquals(
    toInvoice(reservation({ recipient: { ...person, ieIndicator: 1 } }), NOW, null).items[0]
      .destinationIcms,
    undefined,
  )
})

Deno.test('a product exception overrides the state rate', () => {
  assertEquals(productDifal({ difal: { internalRate: 20 } }, { internalRate: 18, fcpRate: 2 }), {
    internalRate: 20,
    fcpRate: 2,
  })
  assertEquals(productDifal(null, null), null)
})

Deno.test('the built NF-e carries the DIFAL amounts of the base única', async () => {
  const client = new NfeClient({
    state: 'AM',
    environment: 'homologation',
    certificate: await createTestCertificate({ cnpj: '11222333000181' }),
    fetch: createFakeSefaz(),
    software: { name: 'Oilio', version: '1.0' },
  })
  const built = await client.build(toInvoice(reservation({ recipient: person }), NOW, SP))
  const expected = difalAmounts(3000, { internalRate: 18, interstateRate: 12, fcpRate: 2 })
  assert(built.xml.includes('<vBCUFDest>30.00</vBCUFDest>'))
  assert(
    built.xml.includes(
      `<vICMSUFDest>${(expected.destinationCents / 100).toFixed(2)}</vICMSUFDest>`,
    ),
  )
  assert(built.xml.includes(`<vFCPUFDest>${(expected.fcpCents / 100).toFixed(2)}</vFCPUFDest>`))
  assert(built.xml.includes('<vICMSUFRemet>0.00</vICMSUFRemet>'))
})

Deno.test('a return references the sale and comes in without payment', () => {
  const invoice = toInvoice(
    reservation({ purpose: 'return', returnsAccessKey: '1'.repeat(44) }),
    NOW,
    null,
  )
  assertEquals(invoice.purpose, 4)
  assertEquals(invoice.direction, 'in')
  assertEquals(invoice.references, ['1'.repeat(44)])
  assertEquals(invoice.items[0].cfop, '1202')
  assertEquals(invoice.payments, [{ method: '90', amountCents: 0 }])
})

Deno.test('issue, correct, cancel and void against the fake SEFAZ', async () => {
  const client = new NfeClient({
    state: 'AM',
    environment: 'homologation',
    certificate: await createTestCertificate({ cnpj: '11222333000181' }),
    fetch: createFakeSefaz(),
    software: { name: 'Oilio', version: '1.0' },
  })
  const result = await client.authorize(toInvoice(reservation(), new Date(), null))
  assertEquals(result.status, 'authorized')
  if (result.status !== 'authorized') return
  assert(renderDanfeA4(result.xml).includes('DANFE'))

  const correction = await client.correct({
    accessKey: result.accessKey,
    sequence: 1,
    correction: 'Corrige o complemento do endereço',
  })
  assertEquals(correction.status, 'registered')

  const cancellation = await client.cancel({
    accessKey: result.accessKey,
    protocol: result.protocol,
    reason: 'Venda desfeita pelo cliente',
  })
  assertEquals(cancellation.status, 'cancelled')

  const voiding = await client.voidNumbers({
    cnpj: '11222333000181',
    series: 1,
    firstNumber: 1,
    lastNumber: 2,
    reason: 'Numeração pulada por falha',
  })
  assertEquals(voiding.status, 'voided')
})

Deno.test('SVC contingency builds with emission type 6 or 7', async () => {
  const client = new NfeClient({
    state: 'AM',
    environment: 'homologation',
    certificate: await createTestCertificate({ cnpj: '11222333000181' }),
    fetch: createFakeSefaz(),
    software: { name: 'Oilio', version: '1.0' },
    contingency: { type: 'svc-rs', since: new Date(), reason: 'SEFAZ do Amazonas fora do ar' },
  })
  const built = await client.build(toInvoice(reservation(), new Date(), null))
  assertEquals(built.emissionType, 7)
})

Deno.test('NF-e: cash pays the exact total, without change', () => {
  const base = reservation()
  const invoice = toInvoice(
    { ...base, order: { ...base.order, paymentMethod: 'cash', cashReceivedCents: 99_999_00 } },
    NOW,
    null,
  )
  assertEquals(invoice.payments.length, 1)
  assertEquals(invoice.payments[0].method, '01')
  assert(invoice.payments[0].amountCents < 99_999_00)
})
