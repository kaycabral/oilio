// A neighbourhood mini market owned by Zé Owner (dev@cbrl.local), the checkout
// mode demo: packaged goods with valid EAN-13 barcodes, weighed goods (kg) with
// a 5-digit scale code, and no agenda. Switch to it from the account menu
// ("Trocar negócio") and open "Caixa".

import type { MeasureUnit } from '@/domain'
import { computeCheckDigit } from '@/product/gtin'
import {
  agendaFixed,
  buildAddress,
  buildOrg,
  buildProductItem,
  buildUnit,
} from '@/shared/fixtures/seed-domain-builders'
import { seedCatalogItem, seedOrgWithOwner, seedUnit } from './org-base'
import { now } from './runtime'

const OWNER = { uid: 'seed-owner', displayName: 'Zé Owner', mobile: '5511999990000' }
const ORG_ID = 'seed-org-mercadinho'
const UNIT_ID = 'seed-unit-mercadinho'

type Item = {
  id: string
  name: string
  priceCents: number
  stock: number
  measureUnit?: MeasureUnit
  ean?: string
  sku?: string
}

function ean13(first12: string): string {
  return `${first12}${computeCheckDigit(first12)}`
}

const PACKAGED: [string, string, number][] = [
  ['leite', 'Leite Integral 1L', 549],
  ['cafe', 'Café Torrado e Moído 500g', 1999],
  ['arroz', 'Arroz Branco Tipo 1 5kg', 2890],
  ['feijao', 'Feijão Carioca 1kg', 899],
  ['acucar', 'Açúcar Refinado 1kg', 479],
  ['oleo', 'Óleo de Soja 900ml', 749],
  ['macarrao', 'Macarrão Espaguete 500g', 429],
  ['molho', 'Molho de Tomate 340g', 289],
  ['farinha', 'Farinha de Trigo 1kg', 599],
  ['sal', 'Sal Refinado 1kg', 249],
  ['biscoito', 'Biscoito Cream Cracker 400g', 549],
  ['refri', 'Refrigerante Cola 2L', 999],
  ['agua', 'Água Mineral sem Gás 500ml', 229],
  ['cerveja', 'Cerveja Lata 350ml', 399],
  ['suco', 'Suco de Uva Integral 1L', 1290],
  ['iogurte', 'Iogurte Morango 170g', 349],
  ['manteiga', 'Manteiga com Sal 200g', 1299],
  ['ovos', 'Ovos Brancos 12un', 1190],
  ['detergente', 'Detergente Neutro 500ml', 279],
  ['sabao', 'Sabão em Pó 1,6kg', 1890],
  ['papel', 'Papel Higiênico 12 rolos', 2190],
  ['creme', 'Creme Dental 90g', 449],
  ['sabonete', 'Sabonete 85g', 239],
  ['chocolate', 'Chocolate ao Leite 90g', 699],
]

const WEIGHED: [string, string, number, string][] = [
  ['pao', 'Pão Francês', 1690, '00001'],
  ['banana', 'Banana Prata', 699, '00002'],
  ['tomate', 'Tomate', 899, '00003'],
  ['queijo', 'Queijo Mussarela', 4990, '00004'],
  ['presunto', 'Presunto Cozido', 3990, '00005'],
]

const ITEMS: Item[] = [
  ...PACKAGED.map(([id, name, priceCents], i) => ({
    id: `mer-${id}`,
    name,
    priceCents,
    stock: 48,
    ean: ean13(`7891000${String(100 + i).padStart(5, '0')}`),
  })),
  ...WEIGHED.map(([id, name, priceCents, sku]) => ({
    id: `mer-${id}`,
    name,
    priceCents,
    stock: 25,
    measureUnit: 'kg' as const,
    sku,
  })),
]

export async function seedMercadinho(): Promise<void> {
  await seedOrgWithOwner({
    org: buildOrg(ORG_ID, OWNER.uid, now, {
      name: 'Mercadinho Bom Preço',
      slug: 'mercadinho-bom-preco',
      vertical: 'other',
    }),
    owner: OWNER,
    now,
  })

  await seedUnit(
    buildUnit(UNIT_ID, ORG_ID, now, {
      name: 'Loja',
      slug: 'mercadinho-loja',
      address: buildAddress({ neighborhood: 'Centro', street: 'Rua das Flores' }),
      agenda: agendaFixed(),
    }),
    OWNER.uid,
  )

  for (const item of ITEMS) {
    await seedCatalogItem(
      buildProductItem(item.id, ORG_ID, now, {
        name: item.name,
        priceCents: item.priceCents,
        unitStock: { [UNIT_ID]: item.stock },
        unitId: UNIT_ID,
        sku: item.sku ?? null,
        gtin14: item.ean ? `0${item.ean}` : null,
        ...(item.measureUnit ? { measureUnit: item.measureUnit } : {}),
      }),
      OWNER.uid,
    )
  }
}

export function mercadinhoSampleCodes(): string[] {
  return ITEMS.slice(0, 3)
    .map((item) => `${item.ean} (${item.name})`)
    .concat([ean13('200001000845') + ' (etiqueta de balança: Pão Francês R$ 8,45)'])
}
