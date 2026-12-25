import type { MeasureUnit, Order, OrderItem, ProductFiscal } from '@/domain'
import type { Database } from '@/shared/db/database.types'
import { toJsonValue } from '@/shared/db/mappers/json'
import { orderToRow } from '@/shared/db/mappers/order'
import { unitTaxIdentityToRow } from '@/shared/db/mappers/unit'
import { must } from '@/shared/db/query'
import { buildAddress, companyFiscal } from '@/shared/fixtures/seed-domain-builders'
import { createClient } from '@supabase/supabase-js'
import { randomInt } from 'node:crypto'
import { adminDb } from './admin-db'
import { e2ePublishableKey, e2eSupabase } from './app-env'
import { readCatalogItem, seedCustomer, seedProduct, uniqueWhatsapp } from './session'

export const FAKE_SEFAZ_SERIES = {
  authorizes: 1,
  outageOnNormalEmission: 990,
  numberOneAlreadyTaken: 991,
} as const

export const SEFAZ_ROUNDTRIP = { timeout: 30_000 }

const MANAUS_IBGE = '1302603'
const AM_STATE_REGISTRATION = '053123450'
const SERVICE_NATIONAL_CODE = '060101'

export type FiscalUnitInput = {
  orgId: string
  unitId: string
  ownerEmail: string
  ownerPassword: string
  nfceSeries?: number
  nfceNextNumber?: number
  offlineContingency?: boolean
  autoIssue?: boolean
  nfe?: boolean
  nfse?: boolean
}

function cnpjCheckDigit(digits: number[]): number {
  const weights =
    digits.length === 12
      ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
      : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
  const sum = digits.reduce((acc, digit, i) => acc + digit * (weights[i] ?? 0), 0)
  const rest = sum % 11
  return rest < 2 ? 0 : 11 - rest
}

export function uniqueCnpj(): string {
  const base = [...Array.from({ length: 8 }, () => randomInt(10)), 0, 0, 0, 1]
  const first = cnpjCheckDigit(base)
  const second = cnpjCheckDigit([...base, first])
  return [...base, first, second].join('')
}

async function ownerDb(email: string, password: string) {
  const db = createClient<Database>(e2eSupabase().apiUrl, e2ePublishableKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { error } = await db.auth.signInWithPassword({ email, password })
  if (error) throw error
  return db
}

export async function seedFiscalUnit(input: FiscalUnitInput): Promise<{ cnpj: string }> {
  const cnpj = uniqueCnpj()
  const now = new Date().toISOString()
  const db = adminDb()
  must(
    await db
      .from('units')
      .update({
        fiscal_kind: 'company',
        fiscal: toJsonValue(
          companyFiscal(cnpj, now, { isMei: false, taxRegime: 'simples_nacional' }),
        ),
        address: toJsonValue(
          buildAddress({
            postalCode: '69059-420',
            state: 'AM',
            city: 'Manaus',
            neighborhood: 'Santa Etelvina',
            street: 'Rua Nossa Senhora de Fátima',
            number: '827',
          }),
        ),
        ...unitTaxIdentityToRow({
          kind: 'company',
          taxId: cnpj,
          legalName: 'Comércio E2E Ltda',
          tradeName: 'Comércio E2E',
        }),
      })
      .eq('org_id', input.orgId)
      .eq('id', input.unitId),
  )
  must(
    await db.rpc('nfce_store_certificate', {
      p_org_id: input.orgId,
      p_unit_id: input.unitId,
      p_pfx_base64: 'ZTJlLWZha2UtY2VydGlmaWNhdGU=',
      p_password: 'e2e',
      p_cnpj: cnpj,
      p_not_after: new Date(Date.now() + 300 * 86_400_000).toISOString(),
    }),
  )
  const owner = await ownerDb(input.ownerEmail, input.ownerPassword)
  must(
    await owner.rpc('save_unit_nfce_settings', {
      p_org_id: input.orgId,
      p_unit_id: input.unitId,
      p_enabled: true,
      p_state_registration: AM_STATE_REGISTRATION,
      p_city_ibge_code: MANAUS_IBGE,
      p_series: input.nfceSeries ?? FAKE_SEFAZ_SERIES.authorizes,
      p_next_number: input.nfceNextNumber ?? 1,
      p_csc_id: '000001',
      p_csc_secret: 'E2E0FAKE0CSC0SECRET0000000000000000',
      p_default_cfop: '5102',
      p_default_csosn: '102',
      p_default_pis_cofins_cst: '49',
      p_default_icms_cst: '00',
      p_default_icms_rate: 0,
      p_default_pis_rate: 0,
      p_default_cofins_rate: 0,
      p_default_ibs_cbs_cst: '000',
      p_default_ibs_cbs_classification: '000001',
      p_simples_ibs_cbs: false,
    }),
  )
  if (input.offlineContingency || input.autoIssue) {
    must(
      await owner.rpc('save_unit_nfce_retail', {
        p_org_id: input.orgId,
        p_unit_id: input.unitId,
        p_buyer_id_threshold_cents: 1_000_000,
        p_scale_code_length: 5,
        p_scale_value: 'price',
        p_offline_contingency: input.offlineContingency ?? false,
        p_auto_issue: input.autoIssue ?? false,
      }),
    )
  }
  if (input.nfe) {
    must(
      await db
        .from('unit_nfe_settings')
        .upsert(
          { org_id: input.orgId, unit_id: input.unitId, enabled: true, series: 1, next_number: 1 },
          { onConflict: 'org_id,unit_id' },
        ),
    )
  }
  if (input.nfse) {
    must(
      await db.from('unit_nfse_settings').upsert(
        {
          org_id: input.orgId,
          unit_id: input.unitId,
          enabled: true,
          municipal_registration: '12345',
          city_ibge_code: MANAUS_IBGE,
          series: 1,
          next_number: 1,
          default_national_code: SERVICE_NATIONAL_CODE,
          simples_tax_rate: 6,
        },
        { onConflict: 'org_id,unit_id' },
      ),
    )
  }
  return { cnpj }
}

export type FiscalProductSeed = {
  name: string
  priceCents: number
  stock: number
  ncm?: string
  cest?: string
  gtin14?: string
  measureUnit?: MeasureUnit
  fiscal?: ProductFiscal
}

export async function seedFiscalProduct(
  orgId: string,
  unitId: string,
  opts: FiscalProductSeed,
): Promise<string> {
  const { ncm = '25232910', cest, fiscal, ...product } = opts
  const id = await seedProduct(orgId, { ...product, ncm, unitId })
  must(
    await adminDb()
      .from('catalog_items')
      .update({ ncm, cest: cest ?? null, ...(fiscal ? { fiscal: toJsonValue(fiscal) } : {}) })
      .eq('org_id', orgId)
      .eq('id', id),
  )
  return id
}

const SIMPLES_ST = {
  origin: '0',
  cfop: '5405',
  icms: { code: '500' },
} as const satisfies ProductFiscal
const SIMPLES_TAXED = {
  origin: '0',
  cfop: '5102',
  icms: { code: '102' },
} as const satisfies ProductFiscal

/**
 * @remarks A hardware store mix (from TJ Ferragens' authorized NFC-e in AM): items with and without
 * tax substitution, with and without barcode, sold by unit, thousand, cubic meter and weight.
 */
export const HARDWARE_STORE_PRODUCTS = [
  {
    name: 'Peneira aro de plástico',
    priceCents: 2500,
    stock: 10,
    ncm: '96040000',
    gtin14: '17898292933072',
    fiscal: SIMPLES_TAXED,
    quantity: 1,
  },
  {
    name: 'Tijolo cerâmico',
    priceCents: 1200,
    stock: 10_000,
    ncm: '69041000',
    measureUnit: 'mil',
    fiscal: SIMPLES_TAXED,
    quantity: 0.5,
  },
  {
    name: 'Areia barranco',
    priceCents: 12000,
    stock: 50,
    ncm: '25051000',
    measureUnit: 'm3',
    fiscal: SIMPLES_TAXED,
    quantity: 0.5,
  },
  {
    name: 'Prego 2x10 Gerdau',
    priceCents: 1800,
    stock: 100,
    ncm: '73170090',
    gtin14: '07891738018978',
    measureUnit: 'kg',
    fiscal: SIMPLES_ST,
    cest: '1005700',
    quantity: 1.25,
  },
  {
    name: 'Tomada 2P+T 20A Canoa Romazi',
    priceCents: 1490,
    stock: 20,
    ncm: '85366910',
    gtin14: '07898017623731',
    fiscal: SIMPLES_ST,
    cest: '1200400',
    quantity: 2,
  },
  {
    name: 'Interruptor simples 10A Canoa Romazi',
    priceCents: 1290,
    stock: 20,
    ncm: '85365090',
    gtin14: '07898017626763',
    fiscal: SIMPLES_ST,
    cest: '1200400',
    quantity: 1,
  },
  {
    name: 'Cimento Poty CP IV 42,5kg',
    priceCents: 4500,
    stock: 100,
    ncm: '25232910',
    gtin14: '07898265335615',
    fiscal: SIMPLES_ST,
    cest: '0500100',
    quantity: 3,
  },
] as const satisfies readonly (FiscalProductSeed & { quantity: number })[]

export type FiscalSaleLine = {
  kind: 'product' | 'service'
  refId: string
  name: string
  quantity: number
  unitPriceCents: number
}

export async function seedFiscalSale(input: {
  orgId: string
  unitId: string
  attributedUserId: string
  lines: FiscalSaleLine[]
  customerId?: string
}): Promise<string> {
  const id = `e2e-order-${Date.now()}-${randomInt(1_000_000)}`
  const now = new Date().toISOString()
  const items: OrderItem[] = input.lines.map((line, index) => ({
    id: `item-${index + 1}`,
    kind: line.kind,
    refId: line.refId,
    name: line.name,
    quantity: line.quantity,
    unitPriceCents: line.unitPriceCents,
    commission: null,
    attributedUserId: input.attributedUserId,
  }))
  const totalCents = items.reduce((sum, item) => sum + item.quantity * item.unitPriceCents, 0)
  const order: Order = {
    id,
    orgId: input.orgId,
    unitId: input.unitId,
    customerId: input.customerId ?? null,
    appointmentId: null,
    status: 'closed',
    items,
    discountCents: 0,
    closedAt: now,
    paymentMethod: 'pix',
    subtotalCents: totalCents,
    totalCents,
    createdAt: now,
    updatedAt: now,
  }
  must(await adminDb().from('orders').insert(orderToRow(order)))
  return id
}

export async function seedFiscalCustomer(input: {
  orgId: string
  ownerEmail: string
  ownerPassword: string
  legalName: string
}): Promise<string> {
  const customerId = await seedCustomer(input.orgId, {
    name: input.legalName,
    mobile: uniqueWhatsapp(),
  })
  const owner = await ownerDb(input.ownerEmail, input.ownerPassword)
  must(
    await owner.rpc('update_customer_profile', {
      p_org_id: input.orgId,
      p_customer_id: customerId,
      p_email: '',
      p_tax_id: uniqueCnpj(),
      p_address: toJsonValue(
        buildAddress({
          postalCode: '69050-010',
          state: 'AM',
          city: 'Manaus',
          neighborhood: 'Chapada',
          street: 'Avenida Djalma Batista',
          number: '1200',
          cityIbgeCode: MANAUS_IBGE,
        }),
      ),
      p_legal_name: input.legalName,
      p_ie_indicator: 9,
      p_state_registration: '',
    }),
  )
  return customerId
}

export async function readFiscalStatuses(
  table: 'fiscal_documents' | 'nfe_documents' | 'nfse_documents',
  orgId: string,
  orderId: string,
): Promise<string[]> {
  const rows = must(
    await adminDb().from(table).select('status').eq('org_id', orgId).eq('order_id', orderId),
  )
  return rows.map((row) => row.status)
}

export async function readOrderStatus(orgId: string, orderId: string): Promise<string | null> {
  const row = must(
    await adminDb()
      .from('orders')
      .select('status')
      .eq('org_id', orgId)
      .eq('id', orderId)
      .maybeSingle(),
  )
  return row?.status ?? null
}

export async function readUnitStock(
  orgId: string,
  productId: string,
  unitId: string,
): Promise<number | null> {
  const item = await readCatalogItem(orgId, productId)
  return item?.kind === 'product' ? (item.unitStock[unitId] ?? null) : null
}

export async function enableInboundNfe(
  orgId: string,
  unitId: string,
  options: { autoCiencia: boolean },
): Promise<void> {
  must(
    await adminDb()
      .from('unit_nfce_settings')
      .update({ inbound_nfe_enabled: true, inbound_nfe_auto_ciencia: options.autoCiencia })
      .eq('org_id', orgId)
      .eq('unit_id', unitId),
  )
}

export async function elapseInboundWait(orgId: string, unitId: string): Promise<void> {
  must(
    await adminDb()
      .from('inbound_dfe_state')
      .update({ next_allowed_at: new Date(Date.now() - 1000).toISOString() })
      .eq('org_id', orgId)
      .eq('unit_id', unitId),
  )
}

export async function flagInboundNfe(orgId: string): Promise<void> {
  must(await adminDb().from('org_features').upsert({ org_id: orgId, feature: 'inbound_nfe' }))
}
