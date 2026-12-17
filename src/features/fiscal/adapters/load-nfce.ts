import type { FiscalDocument, NfceSettings } from '@/domain'
import { DEFAULT_SCALE_LAYOUT, type ScaleLabelLayout } from '@/domain/utils/scale-label'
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

export async function loadScaleLayout(orgId: string, unitId: string): Promise<ScaleLabelLayout> {
  const settings = await loadNfceSettings(orgId, unitId)
  if (!settings) return DEFAULT_SCALE_LAYOUT
  return { codeLength: settings.scaleCodeLength, value: settings.scaleValue }
}

export type OrderNfce = {
  enabled: boolean
  documents: FiscalDocument[]
  buyerIdThresholdCents: number | null
}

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
    buyerIdThresholdCents: settings?.buyerIdThresholdCents ?? null,
    documents: must(documents).map(fiscalDocumentFromRow),
  }
}
