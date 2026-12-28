import { createTestCertificate, NfseClient } from '@cbrl/dfe'
import { assert, assertEquals, assertStringIncludes, assertThrows } from '@std/assert'
import { createFakeSefin } from './fake.ts'
import {
  type Reservation,
  ServiceInputError,
  toServiceInvoice,
  utcOffsetMinutes,
} from './service.ts'

const SOFTWARE = { name: 'Oilio', version: '1.0' }
const NOW = new Date('2026-12-09T15:00:00Z')

function reservation(overrides: Partial<Reservation> = {}): Reservation {
  return {
    documentId: 'doc-1',
    pendingDpsId: null,
    environment: 'homologation',
    series: 1,
    number: 7,
    customerTaxId: null,
    replaces: null,
    unit: {
      id: 'unit-a',
      name: 'Barbearia',
      timezone: 'America/Manaus',
      fiscal: { taxId: '11.222.333/0001-81', companyProfile: { taxRegime: 'simples_nacional' } },
      taxIdentity: { legalName: 'Barbearia LTDA' },
    },
    settings: {
      municipalRegistration: '123',
      cityIbgeCode: '1302603',
      defaultNationalCode: '060101',
      defaultNbs: null,
      issRate: 2,
      simplesTaxRate: 6,
      specialRegime: 0,
      ibsCbs: false,
      operationCode: '100301',
      defaultIbsCbsCst: '000',
      defaultIbsCbsClassification: '000001',
    },
    order: {
      id: 'ord-1',
      closedAt: '2026-12-09T14:00:00Z',
      discountCents: 1000,
      subtotalCents: 10000,
      items: [
        {
          refId: 'corte',
          name: 'Corte',
          quantity: 1,
          unitPriceCents: 5000,
          totalCents: 5000,
          fiscal: null,
        },
        {
          refId: 'barba',
          name: 'Barba',
          quantity: 2,
          unitPriceCents: 2000,
          totalCents: 4000,
          fiscal: null,
        },
      ],
    },
    ...overrides,
  }
}

Deno.test('one DPS covers every service with its share of the discount', () => {
  const invoice = toServiceInvoice(reservation(), NOW, SOFTWARE)
  assertEquals(invoice.environment, 'restricted')
  assertEquals(invoice.amountCents, 9000)
  assertEquals(invoice.unconditionalDiscountCents, 900)
  assertEquals(invoice.service.description, 'Corte, 2x Barba')
  assertEquals(invoice.service.nationalCode, '060101')
  assertEquals(invoice.provider.taxId, '11222333000181')
  assertEquals(invoice.provider.simples, 3)
  assertEquals(invoice.provider.simplesRegime, 1)
  assertEquals(invoice.issRate, undefined)
  assertEquals(invoice.simplesTaxRate, 6)
  assertEquals(invoice.utcOffsetMinutes, -240)
  assertEquals(invoice.ibsCbs, undefined)
})

Deno.test('a taker with CPF/CNPJ carries the name the Sefin requires (E0233)', () => {
  const taker = reservation({ customerTaxId: '12345678909', customerName: '  Maria da Silva ' })
  assertEquals(toServiceInvoice(taker, NOW, SOFTWARE).customer, {
    taxId: '12345678909',
    name: 'Maria da Silva',
  })
  assertThrows(
    () => toServiceInvoice({ ...taker, customerName: ' ' }, NOW, SOFTWARE),
    Error,
    'customer_name_missing',
  )
  assertThrows(
    () => toServiceInvoice({ ...taker, customerName: null }, NOW, SOFTWARE),
    Error,
    'customer_name_missing',
  )
  assertEquals(toServiceInvoice(reservation(), NOW, SOFTWARE).customer, undefined)
})

Deno.test('a replacement issues to the taker the reservation inherited', () => {
  const replacement = reservation({
    customerTaxId: '00000000000191',
    customerName: 'Empresa Teste',
    replaces: { documentId: 'doc-0', accessKey: '1'.repeat(50) },
  })
  assertEquals(toServiceInvoice(replacement, NOW, SOFTWARE).customer, {
    taxId: '00000000000191',
    name: 'Empresa Teste',
  })
})

Deno.test('IBS/CBS goes out when enabled, with the service classification', () => {
  const base = reservation()
  const invoice = toServiceInvoice(
    reservation({
      settings: { ...base.settings, ibsCbs: true },
      order: {
        ...base.order,
        items: [
          {
            refId: 'corte',
            name: 'Corte',
            quantity: 1,
            unitPriceCents: 5000,
            totalCents: 5000,
            fiscal: { ibsCbs: { cst: '200', classification: '200001' } },
          },
        ],
      },
    }),
    NOW,
    SOFTWARE,
  )
  assertEquals(invoice.ibsCbs, {
    operationCode: '100301',
    finalConsumer: true,
    cst: '200',
    classification: '200001',
  })
})

Deno.test('only a company outside the Simples informs the ISS rate (E0625)', () => {
  const base = reservation()
  const invoice = toServiceInvoice(
    reservation({
      unit: {
        ...base.unit,
        fiscal: { taxId: '11222333000181', companyProfile: { taxRegime: 'other' } },
      },
    }),
    NOW,
    SOFTWARE,
  )
  assertEquals(invoice.issRate, 2)
})

Deno.test('MEI never informs IBS/CBS nor ISS rate', () => {
  const base = reservation()
  const invoice = toServiceInvoice(
    reservation({
      unit: {
        ...base.unit,
        fiscal: { taxId: '11222333000181', companyProfile: { taxRegime: 'mei' } },
      },
      settings: { ...base.settings, ibsCbs: true },
    }),
    NOW,
    SOFTWARE,
  )
  assertEquals(invoice.ibsCbs, undefined)
  assertEquals(invoice.issRate, undefined)
  assertEquals(invoice.provider.simplesRegime, undefined)
})

Deno.test('refuses what the Sefin would reject', () => {
  const base = reservation()
  assertThrows(
    () =>
      toServiceInvoice(
        reservation({ settings: { ...base.settings, simplesTaxRate: null } }),
        NOW,
        SOFTWARE,
      ),
    ServiceInputError,
    'simples_tax_rate_missing',
  )
  assertThrows(
    () =>
      toServiceInvoice(
        reservation({
          order: {
            ...base.order,
            items: [
              ...base.order.items,
              {
                refId: 'x',
                name: 'Estética',
                quantity: 1,
                unitPriceCents: 100,
                totalCents: 100,
                fiscal: { service: { nationalCode: '060102' } },
              },
            ],
          },
        }),
        NOW,
        SOFTWARE,
      ),
    ServiceInputError,
    'mixed_service_codes',
  )
  assertThrows(
    () =>
      toServiceInvoice(
        reservation({ unit: { ...base.unit, fiscal: { taxId: '11222333000181' } } }),
        NOW,
        SOFTWARE,
      ),
    ServiceInputError,
    'tax_regime_not_supported',
  )
})

Deno.test('utc offset follows the unit timezone', () => {
  assertEquals(utcOffsetMinutes('America/Sao_Paulo', NOW), -180)
  assertEquals(utcOffsetMinutes('UTC', NOW), 0)
})

Deno.test('issues, replaces and cancels against the fake Sefin', async () => {
  const client = new NfseClient({
    environment: 'restricted',
    certificate: await createTestCertificate({ cnpj: '11222333000181' }),
    fetch: createFakeSefin(),
    utcOffsetMinutes: -240,
    software: SOFTWARE,
  })
  const invoice = toServiceInvoice(reservation(), NOW, SOFTWARE)
  const issued = await client.issue(invoice)
  assert(issued.status === 'issued')
  assertEquals(issued.accessKey.length, 50)
  assertStringIncludes(issued.xml, '<cTribNac>060101</cTribNac>')
  assertEquals(await client.accessKeyOf(issued.dpsId), issued.accessKey)

  const replacement = await client.replace(
    { ...invoice, number: 8 },
    { accessKey: issued.accessKey, reason: '99', description: 'Valor do serviço corrigido' },
  )
  assert(replacement.status === 'issued')
  assertStringIncludes(replacement.xml, `<chSubstda>${issued.accessKey}</chSubstda>`)

  const cancelled = await client.cancel({
    accessKey: replacement.accessKey,
    authorTaxId: '11222333000181',
    reason: 2,
    description: 'Serviço não foi prestado',
  })
  assertEquals(cancelled.status, 'registered')
})
