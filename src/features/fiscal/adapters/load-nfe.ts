import type { DifalRate, FiscalRecipient, NfeDocument, NfeSettings } from '@/domain'
import type { SoldItem } from '@/features/fiscal/core/nfe-return'
import { sessionDb } from '@/shared/db/client'
import type { Json } from '@/shared/db/database.types'
import {
  DIFAL_STATE_COLUMNS,
  difalRatesFrom,
  FISCAL_RECIPIENT_COLUMNS,
  fiscalRecipientFromRow,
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

export type OrderNfe = {
  enabled: boolean
  documents: NfeDocument[]
  recipients: FiscalRecipient[]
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

export async function loadFiscalRecipients(orgId: string): Promise<FiscalRecipient[]> {
  const db = await sessionDb()
  const rows = must(
    await db
      .from('fiscal_recipients')
      .select(FISCAL_RECIPIENT_COLUMNS)
      .eq('org_id', orgId)
      .is('anonymized_at', null)
      .order('name'),
  )
  return rows.map(fiscalRecipientFromRow)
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
      recipients: [],
      unitState: null,
      difalRates: [],
      soldItems: [],
    }
  }

  const db = await sessionDb()
  const [documents, events, recipients, unit, order, difalRates] = await Promise.all([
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
    loadFiscalRecipients(orgId),
    db.from('units').select('address').eq('org_id', orgId).eq('id', unitId).maybeSingle(),
    db.from('orders').select('items').eq('org_id', orgId).eq('id', orderId).maybeSingle(),
    loadDifalRates(orgId),
  ])
  const eventRows = must(events)
  return {
    enabled: true,
    documents: must(documents).map((row) => nfeDocumentFromRow(row, eventRows)),
    recipients,
    unitState: stateOf(must(unit)?.address ?? null),
    difalRates,
    soldItems: soldItemsOf(must(order)?.items ?? null),
  }
}
