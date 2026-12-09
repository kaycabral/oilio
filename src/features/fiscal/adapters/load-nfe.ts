import type { FiscalRecipient, NfeDocument, NfeSettings } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import type { Json } from '@/shared/db/database.types'
import {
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
}

export async function loadOrderNfe(
  orgId: string,
  unitId: string,
  orderId: string,
): Promise<OrderNfe> {
  const settings = await loadNfeSettings(orgId, unitId)
  if (!settings?.enabled) {
    return { enabled: false, documents: [], recipients: [], unitState: null }
  }

  const db = await sessionDb()
  const [documents, events, recipients, unit] = await Promise.all([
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
    db
      .from('fiscal_recipients')
      .select(FISCAL_RECIPIENT_COLUMNS)
      .eq('org_id', orgId)
      .is('anonymized_at', null)
      .order('name'),
    db.from('units').select('address').eq('org_id', orgId).eq('id', unitId).maybeSingle(),
  ])
  const eventRows = must(events)
  return {
    enabled: true,
    documents: must(documents).map((row) => nfeDocumentFromRow(row, eventRows)),
    recipients: must(recipients).map(fiscalRecipientFromRow),
    unitState: stateOf(must(unit)?.address ?? null),
  }
}
