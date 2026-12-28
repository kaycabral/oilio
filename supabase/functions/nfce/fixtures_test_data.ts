import type { Reservation, ReservedItem } from './invoice.ts'

export const cement: ReservedItem = {
  kind: 'product',
  refId: 'cimento',
  name: 'Cimento CP II 50kg',
  quantity: 2,
  measureUnit: 'sc',
  unitPriceCents: 3990,
  totalCents: 7980,
  sku: 'CIM50',
  code: '000001',
  gtin14: '07891234567895',
  ncm: '25232910',
  cest: null,
  fiscal: {
    origin: '0',
    cfop: '5102',
    icms: { code: '102' },
    pisCofins: { cst: '49' },
    ibsCbs: { cst: '000', classification: '000001' },
  },
}

export const service: ReservedItem = {
  ...cement,
  kind: 'service',
  refId: 'frete',
  name: 'Entrega',
  quantity: 1,
  unitPriceCents: 2020,
  totalCents: 2020,
  sku: null,
  gtin14: null,
  ncm: null,
}

export const reservation: Reservation = {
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
    stateRegistration: '053456785',
    cityIbgeCode: '1302603',
    cscId: null,
    simplesIbsCbs: false,
    buyerIdThresholdCents: 1000000,
    offlineContingency: false,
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
