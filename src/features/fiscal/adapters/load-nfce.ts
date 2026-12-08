import type { FiscalDocument, NfceSettings } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import {
  FISCAL_DOCUMENT_COLUMNS,
  fiscalDocumentFromRow,
  NFCE_SETTINGS_COLUMNS,
  nfceSettingsFromRow,
} from '@/shared/db/mappers/fiscal'
import { must } from '@/shared/db/query'
import 'server-only'

export async function loadNfceSettings(
  orgId: string,
  unitId: string,
): Promise<NfceSettings | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('unit_nfce_settings')
      .select(NFCE_SETTINGS_COLUMNS)
      .eq('org_id', orgId)
      .eq('unit_id', unitId)
      .maybeSingle(),
  )
  return row ? nfceSettingsFromRow(row) : null
}

export type OrderNfce = { enabled: boolean; documents: FiscalDocument[] }

export async function loadOrderNfce(
  orgId: string,
  unitId: string,
  orderId: string,
): Promise<OrderNfce> {
  const db = await sessionDb()
  const [settings, documents] = await Promise.all([
    loadNfceSettings(orgId, unitId),
    db
      .from('fiscal_documents')
      .select(FISCAL_DOCUMENT_COLUMNS)
      .eq('org_id', orgId)
      .eq('order_id', orderId)
      .order('created_at', { ascending: false }),
  ])
  return {
    enabled: settings?.enabled ?? false,
    documents: must(documents).map(fiscalDocumentFromRow),
  }
}
