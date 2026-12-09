import type { NfseDocument, NfseSettings } from '@/domain'
import { sessionDb } from '@/shared/db/client'
import {
  NFSE_DOCUMENT_COLUMNS,
  NFSE_SETTINGS_COLUMNS,
  nfseDocumentFromRow,
  nfseSettingsFromRow,
} from '@/shared/db/mappers/nfse'
import { must } from '@/shared/db/query'
import 'server-only'

export async function loadNfseSettings(
  orgId: string,
  unitId: string,
): Promise<NfseSettings | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('unit_nfse_settings')
      .select(NFSE_SETTINGS_COLUMNS)
      .eq('org_id', orgId)
      .eq('unit_id', unitId)
      .maybeSingle(),
  )
  return row ? nfseSettingsFromRow(row) : null
}

export type OrderNfse = { enabled: boolean; documents: NfseDocument[] }

export async function loadOrderNfse(
  orgId: string,
  unitId: string,
  orderId: string,
): Promise<OrderNfse> {
  const db = await sessionDb()
  const [settings, documents] = await Promise.all([
    loadNfseSettings(orgId, unitId),
    db
      .from('nfse_documents')
      .select(NFSE_DOCUMENT_COLUMNS)
      .eq('org_id', orgId)
      .eq('order_id', orderId)
      .order('created_at', { ascending: false }),
  ])
  return {
    enabled: settings?.enabled ?? false,
    documents: must(documents).map(nfseDocumentFromRow),
  }
}
