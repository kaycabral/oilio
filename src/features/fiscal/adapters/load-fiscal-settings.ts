import {
  isCompanyUnitFiscal,
  type Membership,
  type NfceSettings,
  type NfeSettings,
  type NfseSettings,
  type TaxIdentity,
  type Unit,
} from '@/domain'
import { countProductsWithoutNcm } from '@/features/catalog/adapters/product-invoicing'
import {
  loadFiscalSetupHints,
  type FiscalSetupHints,
} from '@/features/fiscal/adapters/load-fiscal-setup'
import { loadNfceSettings } from '@/features/fiscal/adapters/load-nfce'
import { loadNfeSettings } from '@/features/fiscal/adapters/load-nfe'
import { loadNfseSettings } from '@/features/fiscal/adapters/load-nfse'
import { refreshRegistryInBackground } from '@/features/fiscal/adapters/registry-refresh'
import { registryCheckDue } from '@/features/fiscal/core/fiscal-setup'
import { getUnitById, getUnitTaxIdentity } from '@/shared/org/unit-read'
import 'server-only'

export type UnitFiscalSettings = {
  unit: Unit
  taxIdentity: TaxIdentity | null
  nfce: NfceSettings | null
  nfe: NfeSettings | null
  nfse: NfseSettings | null
  hints: FiscalSetupHints
  productsWithoutNcm: number
}

export type FiscalSettingsData = {
  unit: UnitFiscalSettings | null
  canManage: boolean
}

const NO_HINTS: FiscalSetupHints = { regime: null, cityIbgeCode: null, internalIcmsRate: null }

async function loadUnitFiscal(orgId: string, unitId: string): Promise<UnitFiscalSettings | null> {
  const [unit, taxIdentity] = await Promise.all([
    getUnitById(orgId, unitId),
    getUnitTaxIdentity(orgId, unitId),
  ])
  if (!unit) return null
  if (!isCompanyUnitFiscal(unit.fiscal)) {
    return {
      unit,
      taxIdentity,
      nfce: null,
      nfe: null,
      nfse: null,
      hints: NO_HINTS,
      productsWithoutNcm: 0,
    }
  }
  const [nfce, nfse, nfe, hints, productsWithoutNcm] = await Promise.all([
    loadNfceSettings(orgId, unit.id),
    loadNfseSettings(orgId, unit.id),
    loadNfeSettings(orgId, unit.id),
    loadFiscalSetupHints(unit),
    countProductsWithoutNcm(orgId, unit.id),
  ])
  return { unit, taxIdentity, nfce, nfe, nfse, hints, productsWithoutNcm }
}

export async function loadFiscalSettings(
  membership: Membership,
  activeUnitId: string | null,
): Promise<FiscalSettingsData> {
  const unit = activeUnitId ? await loadUnitFiscal(membership.orgId, activeUnitId) : null
  const canManage = membership.permissions.canManageOperators
  if (
    canManage &&
    unit?.nfce?.certificateNotAfter &&
    registryCheckDue(unit.nfce?.registryCheck ?? null, new Date())
  ) {
    refreshRegistryInBackground(membership.orgId, unit.unit.id)
  }
  return { unit, canManage }
}
