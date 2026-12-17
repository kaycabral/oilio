import { Address, TaxIdentity, type DifalRate, type NfeDocument, type NfeSettings } from '@/domain'
import {
  customerProfileFrom,
  type CustomerProfile,
} from '@/features/customers/core/customer-profile'
import type { SoldItem } from '@/features/fiscal/core/nfe-return'
import { sessionDb } from '@/shared/db/client'
import type { Json } from '@/shared/db/database.types'
import {
  DIFAL_STATE_COLUMNS,
  difalRatesFrom,
  NFE_DOCUMENT_COLUMNS,
  NFE_EVENT_COLUMNS,
  NFE_SETTINGS_COLUMNS,
  nfeDocumentFromRow,
  nfeSettingsFromRow,
} from '@/shared/db/mappers/nfe'
import { must } from '@/shared/db/query'
import 'server-only'

function stateOf(address: Json): string | null {
  if (typeof address !== 'object' || address === null || Array.isArray(address)) return null
  const state = address.state
  return typeof state === 'string' ? state.toUpperCase() : null
}

export async function loadNfeSettings(orgId: string, unitId: string): Promise<NfeSettings | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('unit_nfe_settings')
      .select(NFE_SETTINGS_COLUMNS)
      .eq('org_id', orgId)
      .eq('unit_id', unitId)
      .maybeSingle(),
  )
  return row ? nfeSettingsFromRow(row) : null
}

export type NfeCustomer = {
  id: string
  name: string
  hasAccount: boolean
  profile: CustomerProfile
}

export type OrderNfe = {
  enabled: boolean
  documents: NfeDocument[]
  customers: NfeCustomer[]
  orderCustomerId: string | null
  unitState: string | null
  difalRates: DifalRate[]
  soldItems: SoldItem[]
}

function soldItemsOf(items: Json): SoldItem[] {
  if (!Array.isArray(items)) return []
  return items.map((item) => {
    const entry = typeof item === 'object' && item !== null && !Array.isArray(item) ? item : {}
    return {
      kind: typeof entry.kind === 'string' ? entry.kind : '',
      name: typeof entry.name === 'string' ? entry.name : '',
      quantity: typeof entry.quantity === 'number' ? entry.quantity : 0,
    }
  })
}

export async function loadDifalRates(orgId: string): Promise<DifalRate[]> {
  const db = await sessionDb()
  const [defaults, custom] = await Promise.all([
    db.from('difal_state_rates').select(DIFAL_STATE_COLUMNS).order('state'),
    db.from('org_difal_rates').select(DIFAL_STATE_COLUMNS).eq('org_id', orgId),
  ])
  return difalRatesFrom(must(defaults), must(custom))
}

const NFE_CUSTOMER_COLUMNS =
  'id, users!inner(display_name, email, tax_identity, address, claimed_at)' as const

type NfeCustomerRow = {
  id: string
  users: {
    display_name: string | null
    email: string | null
    tax_identity: Json | null
    address: Json | null
    claimed_at: string | null
  }
}

function nfeCustomerFromRow(row: NfeCustomerRow): NfeCustomer {
  const tax = TaxIdentity.safeParse(row.users.tax_identity)
  const address = Address.safeParse(row.users.address)
  return {
    id: row.id,
    name: row.users.display_name ?? 'Cliente',
    hasAccount: row.users.claimed_at !== null,
    profile: customerProfileFrom({
      email: row.users.email,
      taxIdentity: tax.success ? tax.data : null,
      address: address.success ? address.data : null,
    }),
  }
}

function rank(customer: NfeCustomer, orderCustomerId: string | null): number {
  return customer.id === orderCustomerId ? 0 : 1
}

export async function loadNfeCustomers(
  orgId: string,
  orderCustomerId: string | null,
): Promise<NfeCustomer[]> {
  const db = await sessionDb()
  const active = () =>
    db.from('customers').select(NFE_CUSTOMER_COLUMNS).eq('org_id', orgId).is('deactivated_at', null)
  const [withTaxId, ofOrder] = await Promise.all([
    active().not('users.tax_identity', 'is', null).is('archived_at', null),
    orderCustomerId ? active().eq('id', orderCustomerId) : Promise.resolve(null),
  ])
  const rows = [...(ofOrder ? must(ofOrder) : []), ...must(withTaxId)]
  const seen = new Set<string>()
  return rows
    .filter((row) => !seen.has(row.id) && seen.add(row.id))
    .map(nfeCustomerFromRow)
    .sort(
      (a, b) => rank(a, orderCustomerId) - rank(b, orderCustomerId) || a.name.localeCompare(b.name),
    )
}

export async function loadOrderNfe(
  orgId: string,
  unitId: string,
  orderId: string,
): Promise<OrderNfe> {
  const settings = await loadNfeSettings(orgId, unitId)
  if (!settings?.enabled) {
    return {
      enabled: false,
      documents: [],
      customers: [],
      orderCustomerId: null,
      unitState: null,
      difalRates: [],
      soldItems: [],
    }
  }

  const db = await sessionDb()
  const orderRow = must(
    await db
      .from('orders')
      .select('items, customer_id')
      .eq('org_id', orgId)
      .eq('id', orderId)
      .maybeSingle(),
  )
  const orderCustomerId = orderRow?.customer_id ?? null
  const [documents, events, customers, unit, difalRates] = await Promise.all([
    db
      .from('nfe_documents')
      .select(NFE_DOCUMENT_COLUMNS)
      .eq('org_id', orgId)
      .eq('order_id', orderId)
      .order('created_at', { ascending: false }),
    db
      .from('nfe_events')
      .select(`${NFE_EVENT_COLUMNS}, nfe_documents!inner(order_id)`)
      .eq('org_id', orgId)
      .eq('nfe_documents.order_id', orderId),
    loadNfeCustomers(orgId, orderCustomerId),
    db.from('units').select('address').eq('org_id', orgId).eq('id', unitId).maybeSingle(),
    loadDifalRates(orgId),
  ])
  const eventRows = must(events)
  return {
    enabled: true,
    documents: must(documents).map((row) => nfeDocumentFromRow(row, eventRows)),
    customers,
    orderCustomerId,
    unitState: stateOf(must(unit)?.address ?? null),
    difalRates,
    soldItems: soldItemsOf(orderRow?.items ?? null),
  }
}
