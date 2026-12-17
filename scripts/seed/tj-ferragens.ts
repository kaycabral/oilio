// TJ Ferragens — the real hardware/building-materials store in Manaus that
// pilots fiscal emission (#284), owned here by Zé Owner (dev@cbrl.local) so it
// can be tested against the real SEFAZ-AM homologation (#372). Only public
// Receita data is seeded (CNPJ, trade name, address, CNAE, Simples): the A1
// certificate, IE and CSC are entered through the unit screen and never live
// in the repo. Closed sales are left without documents, ready to emit NFC-e or
// NF-e. Switch to it from the account menu ("Trocar negócio").

import type { MeasureUnit } from '@/domain'
import type { OrderItem } from '@/domain/types/order'
import { unitTaxIdentityToRow } from '@/shared/db/mappers/unit'
import { must } from '@/shared/db/query'
import {
  agendaFixed,
  buildAddress,
  buildOrderItem,
  buildOrg,
  buildProductItem,
  buildUnit,
  companyFiscal,
} from '@/shared/fixtures/seed-domain-builders'
import { seedClosedSale } from './closed-sale'
import { seedDb } from './db'
import { nextFiscalNumber } from './fiscal-numbering'
import { seedFiscalSecrets } from './fiscal-secrets'
import { seedCatalogItem, seedCustomer, seedOrgWithOwner, seedUnit } from './org-base'
import { daysFromNow, now } from './runtime'

const TAX_ID = '44769371000108'

const OWNER = { uid: 'seed-owner', displayName: 'Zé Owner', mobile: '5511999990000' }
const ORG_ID = 'seed-org-tj'
const UNIT_ID = 'seed-unit-tj'

// Public SEFAZ-AM registration (IE) and the homologation CSC id generated on
// 2026-12-16; the CSC itself and the A1 come from `.env.local` (SEED_TJ_*).
const NFCE_SETTINGS = {
  stateRegistration: '054410126',
  cityIbgeCode: '1302603',
  series: 1,
  nextNumber: 1,
  cscId: '000001',
  simplesIbsCbs: true,
}

interface SeedCatalogProduct {
  id: string
  name: string
  priceCents: number
  stock: number
  measureUnit: MeasureUnit
  ncm: string
}

const PRODUCTS: SeedCatalogProduct[] = [
  {
    id: 'tj-cimento',
    name: 'Cimento CP-II 50kg',
    priceCents: 3990,
    stock: 200,
    measureUnit: 'sc',
    ncm: '25232910',
  },
  {
    id: 'tj-areia',
    name: 'Areia média',
    priceCents: 15000,
    stock: 20,
    measureUnit: 'm3',
    ncm: '25051000',
  },
  {
    id: 'tj-prego',
    name: 'Prego 17x27 com cabeça',
    priceCents: 1890,
    stock: 80,
    measureUnit: 'kg',
    ncm: '73170090',
  },
  {
    id: 'tj-parafuso',
    name: 'Parafuso sextavado 1/4" x 2"',
    priceCents: 120,
    stock: 1500,
    measureUnit: 'un',
    ncm: '73181500',
  },
  {
    id: 'tj-cano',
    name: 'Tubo PVC soldável 25mm 6m',
    priceCents: 2490,
    stock: 120,
    measureUnit: 'un',
    ncm: '39172300',
  },
  {
    id: 'tj-fio',
    name: 'Fio flexível 2,5mm',
    priceCents: 350,
    stock: 2000,
    measureUnit: 'm',
    ncm: '85444900',
  },
  {
    id: 'tj-torneira',
    name: 'Torneira de jardim 1/2"',
    priceCents: 2290,
    stock: 40,
    measureUnit: 'un',
    ncm: '84818019',
  },
  {
    id: 'tj-cadeado',
    name: 'Cadeado latão 30mm',
    priceCents: 3190,
    stock: 35,
    measureUnit: 'un',
    ncm: '83011000',
  },
  {
    id: 'tj-lampada',
    name: 'Lâmpada LED 9W',
    priceCents: 990,
    stock: 150,
    measureUnit: 'un',
    ncm: '85395200',
  },
  {
    id: 'tj-tinta',
    name: 'Tinta acrílica fosca 18L',
    priceCents: 36900,
    stock: 15,
    measureUnit: 'un',
    ncm: '32091010',
  },
]

const CUSTOMERS = [
  { name: 'Cliente Balcão Teste', mobile: '5592999887701' },
  { name: 'Obra Teste Homologação', mobile: '5592999887702' },
]

// Closed sales without fiscal documents, one per payment method / shape the
// #372 matrix exercises (cash, card, PIX, weighed/fractional quantities).
const SALES: {
  id: string
  customer: number
  paymentMethod: 'pix' | 'cash' | 'debit_card' | 'credit_card'
  daysAgo: number
  lines: [string, number][]
}[] = [
  {
    id: 'tj-sale-cash',
    customer: 0,
    paymentMethod: 'cash',
    daysAgo: 0,
    lines: [
      ['tj-cimento', 2],
      ['tj-prego', 1.5],
    ],
  },
  {
    id: 'tj-sale-pix',
    customer: 0,
    paymentMethod: 'pix',
    daysAgo: 0,
    lines: [
      ['tj-cano', 4],
      ['tj-torneira', 1],
    ],
  },
  {
    id: 'tj-sale-debit',
    customer: 1,
    paymentMethod: 'debit_card',
    daysAgo: 0,
    lines: [
      ['tj-fio', 25],
      ['tj-lampada', 6],
    ],
  },
  {
    id: 'tj-sale-credit',
    customer: 1,
    paymentMethod: 'credit_card',
    daysAgo: 0,
    lines: [
      ['tj-tinta', 1],
      ['tj-cadeado', 2],
    ],
  },
  {
    id: 'tj-sale-mixed',
    customer: 1,
    paymentMethod: 'pix',
    daysAgo: 0,
    lines: [
      ['tj-areia', 0.5],
      ['tj-parafuso', 40],
    ],
  },
]

const customerId = (i: number) => `${ORG_ID}-cust-${i}`

function line(orderId: string, idx: number, productId: string, quantity: number): OrderItem {
  const p = PRODUCTS.find((x) => x.id === productId)
  if (!p) throw new Error(`tj seed: unknown product ${productId}`)
  return buildOrderItem(`${orderId}-oi-${idx}`, OWNER.uid, {
    kind: 'product',
    refId: p.id,
    name: p.name,
    quantity,
    measureUnit: p.measureUnit,
    unitPriceCents: p.priceCents,
    commission: null,
  })
}

export async function seedTjFerragens(): Promise<void> {
  await seedOrgWithOwner({
    org: buildOrg(ORG_ID, OWNER.uid, now, {
      name: 'TJ Ferragens',
      slug: 'tj-ferragens',
      vertical: 'other',
    }),
    owner: OWNER,
    now,
  })

  await seedUnit(
    buildUnit(UNIT_ID, ORG_ID, now, {
      name: 'Loja',
      slug: 'tj-loja',
      address: buildAddress({
        postalCode: '69059-420',
        state: 'AM',
        city: 'Manaus',
        neighborhood: 'Santa Etelvina',
        street: 'Rua Nossa Senhora de Fátima',
        number: '827',
      }),
      agenda: agendaFixed(),
      fiscal: companyFiscal(TAX_ID, now, {
        isMei: false,
        taxRegime: 'simples_nacional',
        primaryActivity: {
          code: '4744099',
          description: 'Comércio varejista de materiais de construção em geral',
        },
      }),
    }),
    OWNER.uid,
  )
  must(
    await seedDb()
      .from('units')
      .update(
        unitTaxIdentityToRow({
          kind: 'company',
          taxId: TAX_ID,
          legalName: 'TJ Ferragens e Materiais de Construção',
          tradeName: 'TJ Ferragens',
        }),
      )
      .eq('org_id', ORG_ID)
      .eq('id', UNIT_ID),
  )
  // Fiscal emission is a Pro feature: unlock the unit without billing.
  must(
    await seedDb()
      .from('unit_billing_holds')
      .upsert(
        { org_id: ORG_ID, unit_id: UNIT_ID, reason: 'seed: fiscal homologation pilot' },
        { onConflict: 'org_id,unit_id' },
      ),
  )

  for (const p of PRODUCTS) {
    await seedCatalogItem(
      buildProductItem(p.id, ORG_ID, now, {
        name: p.name,
        priceCents: p.priceCents,
        unitStock: { [UNIT_ID]: p.stock },
        measureUnit: p.measureUnit,
        unitId: UNIT_ID,
        ncm: p.ncm,
      }),
      OWNER.uid,
    )
  }

  for (const [i, c] of CUSTOMERS.entries()) {
    await seedCustomer({
      id: customerId(i),
      orgId: ORG_ID,
      userId: `${customerId(i)}-user`,
      displayName: c.name,
      mobile: c.mobile,
      birthDate: null,
      now,
      actorId: OWNER.uid,
    })
  }

  for (const sale of SALES) {
    await seedClosedSale({
      orderId: sale.id,
      orgId: ORG_ID,
      unitId: UNIT_ID,
      customerId: customerId(sale.customer),
      items: sale.lines.map(([productId, qty], idx) => line(sale.id, idx, productId, qty)),
      paymentMethod: sale.paymentMethod,
      recordedByUid: OWNER.uid,
      memberNames: { [OWNER.uid]: OWNER.displayName },
      now: daysFromNow(sale.daysAgo, 10),
    })
  }

  const nfceSettings = {
    ...NFCE_SETTINGS,
    nextNumber: nextFiscalNumber('unit_nfce_settings', UNIT_ID, NFCE_SETTINGS.nextNumber),
  }
  must(
    await seedDb()
      .from('unit_nfe_settings')
      .upsert(
        {
          org_id: ORG_ID,
          unit_id: UNIT_ID,
          enabled: true,
          series: 1,
          next_number: nextFiscalNumber('unit_nfe_settings', UNIT_ID, 1),
        },
        { onConflict: 'org_id,unit_id' },
      ),
  )
  must(
    await seedDb().from('unit_nfce_settings').upsert(
      {
        org_id: ORG_ID,
        unit_id: UNIT_ID,
        state_registration: NFCE_SETTINGS.stateRegistration,
        city_ibge_code: NFCE_SETTINGS.cityIbgeCode,
        series: NFCE_SETTINGS.series,
        next_number: nfceSettings.nextNumber,
        csc_id: NFCE_SETTINGS.cscId,
        simples_ibs_cbs: NFCE_SETTINGS.simplesIbsCbs,
      },
      { onConflict: 'org_id,unit_id' },
    ),
  )
  await seedFiscalSecrets({
    label: 'TJ Ferragens',
    orgId: ORG_ID,
    unitId: UNIT_ID,
    envPrefix: 'SEED_TJ',
    settings: nfceSettings,
  })
}
