import type { FiscalDocument, NfceSettings } from '@/domain'
import { DEFAULT_SCALE_LAYOUT, type ScaleLabelLayout } from '@/domain/utils/scale-label'
import type { SaleCustomer } from '@/features/fiscal/core/note-buyer'
import { sessionDb } from '@/shared/db/client'
import {
  FISCAL_DOCUMENT_COLUMNS,
  fiscalDocumentFromRow,
  NFCE_SETTINGS_COLUMNS,
  nfceSettingsFromRow,
} from '@/shared/db/mappers/fiscal'
import { must } from '@/shared/db/query'
import 'server-only'
import { z } from 'zod'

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

const LoadedSaleCustomer = z.object({
  id: z.string(),
  name: z.string(),
  mobile: z.string(),
  taxId: z.string().nullable(),
})

/** @remarks The customer of a sale with the CPF/CNPJ on file, for the note; null when the sale has none or who reads cannot charge. */
export async function loadSaleCustomer(
  orgId: string,
  unitId: string,
  customerId: string | null,
): Promise<SaleCustomer | null> {
  if (!customerId) return null
  const db = await sessionDb()
  const { data, error } = await db.rpc('sale_customer', {
    p_org_id: orgId,
    p_unit_id: unitId,
    p_customer_id: customerId,
    p_tax_id: '',
  })
  if (error) return null
  const found = LoadedSaleCustomer.safeParse(data)
  return found.success ? found.data : null
}
