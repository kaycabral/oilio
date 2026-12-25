import type {
  InboundDocument,
  InboundItem,
  InboundKind,
  InboundManifestStatus,
  InboundSituation,
  InboundSyncState,
} from '@/features/fiscal/core/inbound-nfe'
import { sessionDb } from '@/shared/db/client'
import { chunkIds, must, readAllPages } from '@/shared/db/query'
import { resolveActiveUnit } from '@/shared/org/active-unit'
import { requireCan } from '@/shared/org/membership'
import { hasOrgFeature } from '@/shared/org/org-features'
import 'server-only'

const DOCUMENT_COLUMNS =
  'id, access_key, kind, issuer_cnpj, issuer_name, issued_at, total_cents, sefaz_situation, manifest_status, manifest_registered_at, manifest_message'
const ITEM_COLUMNS =
  'document_id, line, supplier_code, description, gtin, ncm, cest, cfop, unit, quantity, unit_value, total_cents'
const PAGE_SIZE = 200

export type InboundNfePage =
  | { status: 'forbidden' }
  | { status: 'off' }
  | { status: 'no-unit' }
  | {
      status: 'ready'
      unitId: string
      unitName: string
      timeZone: string
      enabled: boolean
      hasCertificate: boolean
      canAct: boolean
      sync: InboundSyncState | null
      documents: InboundDocument[]
    }

function kindOf(value: string): InboundKind {
  return value === 'full' ? 'full' : 'summary'
}

function situationOf(value: string): InboundSituation {
  return value === 'cancelled' || value === 'denied' ? value : 'authorized'
}

function manifestOf(value: string): InboundManifestStatus {
  return value === 'pending' || value === 'registered' || value === 'rejected' ? value : 'none'
}

export async function loadInboundNfePage(): Promise<InboundNfePage> {
  const access = await requireCan('canManageCatalog')
  if (!access.ok) return { status: 'forbidden' }
  const { membership } = access.ctx
  if (!(await hasOrgFeature(membership.orgId, 'inbound_nfe'))) return { status: 'off' }
  const { units, activeUnitId } = await resolveActiveUnit(membership)
  const unit = units.find((candidate) => candidate.id === activeUnitId)
  if (!unit) return { status: 'no-unit' }
  const orgId = membership.orgId
  const db = await sessionDb()
  const [settings, state, documents] = await Promise.all([
    db
      .from('unit_nfce_settings')
      .select('inbound_nfe_enabled, certificate_not_after')
      .eq('org_id', orgId)
      .eq('unit_id', unit.id)
      .maybeSingle(),
    db
      .from('inbound_dfe_state')
      .select('next_allowed_at, last_synced_at, last_cstat, last_message, running_until')
      .eq('org_id', orgId)
      .eq('unit_id', unit.id)
      .maybeSingle(),
    db
      .from('inbound_fiscal_documents')
      .select(DOCUMENT_COLUMNS)
      .eq('org_id', orgId)
      .eq('unit_id', unit.id)
      .order('issued_at', { ascending: false, nullsFirst: false })
      .limit(PAGE_SIZE),
  ])
  const settingsRow = must(settings)
  const stateRow = must(state)
  const documentRows = must(documents)
  const fullIds = documentRows.filter((row) => row.kind === 'full').map((row) => row.id)
  const itemRows =
    fullIds.length === 0
      ? []
      : (
          await Promise.all(
            chunkIds(fullIds).map((ids) =>
              readAllPages((from, to) =>
                db
                  .from('inbound_fiscal_document_items')
                  .select(ITEM_COLUMNS)
                  .eq('org_id', orgId)
                  .in('document_id', ids)
                  .order('document_id')
                  .order('line')
                  .range(from, to),
              ),
            ),
          )
        ).flat()
  const itemsByDocument = new Map<string, InboundItem[]>()
  for (const row of itemRows) {
    const list = itemsByDocument.get(row.document_id) ?? []
    list.push({
      line: row.line,
      supplierCode: row.supplier_code,
      description: row.description,
      gtin: row.gtin,
      ncm: row.ncm,
      cest: row.cest,
      cfop: row.cfop,
      unit: row.unit,
      quantity: Number(row.quantity),
      unitValue: Number(row.unit_value),
      totalCents: row.total_cents,
    })
    itemsByDocument.set(row.document_id, list)
  }
  const now = Date.now()
  return {
    status: 'ready',
    unitId: unit.id,
    unitName: unit.name,
    timeZone: unit.timezone,
    enabled: settingsRow?.inbound_nfe_enabled ?? false,
    hasCertificate: settingsRow?.certificate_not_after != null,
    canAct: membership.permissions.canManageOperators,
    sync: stateRow
      ? {
          nextAllowedAt: stateRow.next_allowed_at,
          lastSyncedAt: stateRow.last_synced_at,
          lastCode: stateRow.last_cstat,
          lastMessage: stateRow.last_message,
          running:
            stateRow.running_until !== null && new Date(stateRow.running_until).getTime() > now,
        }
      : null,
    documents: documentRows.map((row) => ({
      id: row.id,
      accessKey: row.access_key,
      kind: kindOf(row.kind),
      issuerCnpj: row.issuer_cnpj,
      issuerName: row.issuer_name,
      issuedAt: row.issued_at,
      totalCents: row.total_cents,
      situation: situationOf(row.sefaz_situation),
      manifestStatus: manifestOf(row.manifest_status),
      manifestRegisteredAt: row.manifest_registered_at,
      manifestMessage: row.manifest_message,
      items: itemsByDocument.get(row.id) ?? [],
    })),
  }
}
