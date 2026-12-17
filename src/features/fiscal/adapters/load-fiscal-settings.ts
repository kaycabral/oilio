import {
  isCompanyUnitFiscal,
  type DifalRate,
  type Membership,
  type NfceSettings,
  type NfeSettings,
  type NfseSettings,
  type TaxIdentity,
  type Unit,
} from '@/domain'
import {
  loadFiscalSetupHints,
  type FiscalSetupHints,
} from '@/features/fiscal/adapters/load-fiscal-setup'
import { loadNfceSettings } from '@/features/fiscal/adapters/load-nfce'
import { loadDifalRates, loadNfeSettings } from '@/features/fiscal/adapters/load-nfe'
import { loadNfseSettings } from '@/features/fiscal/adapters/load-nfse'
import { getUnitById, getUnitTaxIdentity } from '@/shared/org/unit-read'
import 'server-only'

export type UnitFiscalSettings = {
  unit: Unit
  taxIdentity: TaxIdentity | null
  nfce: NfceSettings | null
  nfe: NfeSettings | null
  nfse: NfseSettings | null
  hints: FiscalSetupHints
}

export type FiscalSettingsData = {
  unit: UnitFiscalSettings | null
  difalRates: DifalRate[]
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
    return { unit, taxIdentity, nfce: null, nfe: null, nfse: null, hints: NO_HINTS }
  }
  const [nfce, nfse, nfe, hints] = await Promise.all([
    loadNfceSettings(orgId, unit.id),
    loadNfseSettings(orgId, unit.id),
    loadNfeSettings(orgId, unit.id),
    loadFiscalSetupHints(unit),
  ])
  return { unit, taxIdentity, nfce, nfe, nfse, hints }
}

export async function loadFiscalSettings(
  membership: Membership,
  activeUnitId: string | null,
): Promise<FiscalSettingsData> {
  const [unit, difalRates] = await Promise.all([
    activeUnitId ? loadUnitFiscal(membership.orgId, activeUnitId) : Promise.resolve(null),
    loadDifalRates(membership.orgId),
  ])
  return { unit, difalRates, canManage: membership.permissions.canManageOperators }
}
