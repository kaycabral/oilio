// A building-materials store owned by Zé Owner (dev@cbrl.local), the quote demo
// (#226): products sold by m², m³, sack, kg and thousand, and open sales in every
// quote state — not sent, sent today with a % discount, sent days ago, sent
// without a customer — plus a quote that turned into a closed sale. Switch to it
// from the account menu ("Trocar negócio").

import type { MeasureUnit } from '@/domain'
import { computeItemLineTotal, percentDiscountCents } from '@/domain'
import type { OrderItem } from '@/domain/types/order'
import { orderToRow } from '@/shared/db/mappers/order'
import { must } from '@/shared/db/query'
import {
  agendaFixed,
  buildAddress,
  buildOpenOrder,
  buildOrderItem,
  buildOrg,
  buildProductItem,
  buildUnit,
} from '@/shared/fixtures/seed-domain-builders'
import { seedClosedSale } from './closed-sale'
import { seedDb } from './db'
import { seedCatalogItem, seedCustomer, seedOrgWithOwner, seedUnit } from './org-base'
import { daysFromNow, now } from './runtime'

const OWNER = { uid: 'seed-owner', displayName: 'Zé Owner', mobile: '5511999990000' }
const ORG_ID = 'seed-org-deposito'
const UNIT_ID = 'seed-unit-deposito'

interface SeedCatalogProduct {
  id: string
  name: string
  priceCents: number
  stock: number
  measureUnit: MeasureUnit
}

const PRODUCTS: SeedCatalogProduct[] = [
  {
    id: 'dep-cimento',
    name: 'Cimento CP-II 50kg',
    priceCents: 3890,
    stock: 320,
    measureUnit: 'sc',
  },
  { id: 'dep-areia', name: 'Areia média', priceCents: 16000, stock: 42.5, measureUnit: 'm3' },
  { id: 'dep-brita', name: 'Brita 1', priceCents: 18500, stock: 30, measureUnit: 'm3' },
  { id: 'dep-tijolo', name: 'Tijolo 8 furos', priceCents: 89000, stock: 18, measureUnit: 'mil' },
  {
    id: 'dep-porcelanato',
    name: 'Porcelanato 60x60 acetinado',
    priceCents: 6490,
    stock: 412.8,
    measureUnit: 'm2',
  },
  {
    id: 'dep-argamassa',
    name: 'Argamassa AC-II 20kg',
    priceCents: 2790,
    stock: 150,
    measureUnit: 'sc',
  },
  { id: 'dep-rejunte', name: 'Rejunte flexível', priceCents: 1450, stock: 64, measureUnit: 'kg' },
  {
    id: 'dep-vergalhao',
    name: 'Vergalhão 3/8" 12m',
    priceCents: 5490,
    stock: 200,
    measureUnit: 'un',
  },
  { id: 'dep-fio', name: 'Fio flexível 2,5mm', priceCents: 390, stock: 1500, measureUnit: 'm' },
  {
    id: 'dep-tinta',
    name: 'Tinta acrílica fosca 18L',
    priceCents: 38900,
    stock: 25,
    measureUnit: 'un',
  },
]

const CUSTOMERS = [
  { name: 'José Pereira', mobile: '5586999887701' },
  { name: 'Construtora Alvorada', mobile: '5586999887702' },
  { name: 'Maria das Graças', mobile: '5586999887703' },
  { name: 'Antônio Mestre de Obras', mobile: '5586999887704' },
]

const customerId = (i: number) => `${ORG_ID}-cust-${i}`

function line(orderId: string, idx: number, productId: string, quantity: number): OrderItem {
  const p = PRODUCTS.find((x) => x.id === productId)
  if (!p) throw new Error(`deposito seed: unknown product ${productId}`)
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

interface Quote {
  id: string
  customer: number | null
  lines: [string, number][]
  createdDaysAgo: number
  sentDaysAgo: number | null
  discount?: { percent: number } | { cents: number }
}

const OPEN_QUOTES: Quote[] = [
  {
    id: 'dep-quote-draft',
    customer: 0,
    lines: [
      ['dep-cimento', 10],
      ['dep-areia', 2.5],
      ['dep-brita', 1.5],
    ],
    createdDaysAgo: 0,
    sentDaysAgo: null,
  },
  {
    id: 'dep-quote-sent-today',
    customer: 1,
    lines: [
      ['dep-porcelanato', 32.4],
      ['dep-argamassa', 12],
      ['dep-rejunte', 3.5],
    ],
    createdDaysAgo: 0,
    sentDaysAgo: 0,
    discount: { percent: 5 },
  },
  {
    id: 'dep-quote-sent-4d',
    customer: 2,
    lines: [
      ['dep-tijolo', 2.5],
      ['dep-vergalhao', 12],
      ['dep-cimento', 20],
    ],
    createdDaysAgo: 4,
    sentDaysAgo: 4,
  },
  {
    id: 'dep-quote-walk-in',
    customer: null,
    lines: [
      ['dep-tinta', 2],
      ['dep-fio', 50],
    ],
    createdDaysAgo: 1,
    sentDaysAgo: 1,
    discount: { cents: 2000 },
  },
]

function shareToken(orderId: string): string {
  return Buffer.from(`seed-quote-${orderId}`).toString('base64url')
}

async function markSent(orderId: string, sentDaysAgo: number): Promise<void> {
  must(
    await seedDb()
      .from('orders')
      .update({ sent_at: daysFromNow(-sentDaysAgo, 14), share_token: shareToken(orderId) })
      .eq('org_id', ORG_ID)
      .eq('id', orderId),
  )
}

async function seedOpenQuote(q: Quote): Promise<void> {
  const items = q.lines.map(([productId, qty], idx) => line(q.id, idx, productId, qty))
  const subtotalCents = items.reduce((sum, item) => sum + computeItemLineTotal(item), 0)
  const discountPercent = q.discount && 'percent' in q.discount ? q.discount.percent : null
  const fixedCents = q.discount && 'cents' in q.discount ? q.discount.cents : 0
  const discountCents =
    discountPercent === null ? fixedCents : percentDiscountCents(subtotalCents, discountPercent)
  const createdAt = daysFromNow(-q.createdDaysAgo, 13)
  const order = buildOpenOrder({
    id: q.id,
    orgId: ORG_ID,
    unitId: UNIT_ID,
    customerId: q.customer === null ? '' : customerId(q.customer),
    now: createdAt,
    overrides: {
      customerId: q.customer === null ? null : customerId(q.customer),
      items,
      subtotalCents,
      discountCents,
      discountPercent,
      totalCents: subtotalCents - discountCents,
    },
  })
  must(await seedDb().from('orders').insert(orderToRow(order)))
  if (q.sentDaysAgo !== null) await markSent(q.id, q.sentDaysAgo)
}

export async function seedDeposito(): Promise<void> {
  await seedOrgWithOwner({
    org: buildOrg(ORG_ID, OWNER.uid, now, {
      name: 'Depósito São José',
      slug: 'deposito-sao-jose',
      vertical: 'other',
    }),
    owner: OWNER,
    now,
  })

  await seedUnit(
    buildUnit(UNIT_ID, ORG_ID, now, {
      name: 'Loja',
      slug: 'deposito-loja',
      address: buildAddress({ neighborhood: 'Centro', street: 'Av. Frei Serafim' }),
      agenda: agendaFixed(),
    }),
    OWNER.uid,
  )

  for (const p of PRODUCTS) {
    await seedCatalogItem(
      buildProductItem(p.id, ORG_ID, now, {
        name: p.name,
        priceCents: p.priceCents,
        unitStock: { [UNIT_ID]: p.stock },
        measureUnit: p.measureUnit,
        unitIds: [UNIT_ID],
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

  await seedClosedSale({
    orderId: 'dep-quote-approved',
    orgId: ORG_ID,
    unitId: UNIT_ID,
    customerId: customerId(3),
    items: [
      line('dep-quote-approved', 0, 'dep-cimento', 40),
      line('dep-quote-approved', 1, 'dep-vergalhao', 30),
    ],
    paymentMethod: 'pix',
    recordedByUid: OWNER.uid,
    memberNames: { [OWNER.uid]: OWNER.displayName },
    now: daysFromNow(-2, 15),
  })
  await markSent('dep-quote-approved', 2)

  for (const q of OPEN_QUOTES) await seedOpenQuote(q)
}
