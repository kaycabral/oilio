import { isCompanyUnitFiscal, type Address, type TaxRegime, type UnitFiscal } from '@/domain'
import { ibgeCodeFor } from '@/features/fiscal/core/fiscal-setup'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import 'server-only'

export type FiscalSetupHints = {
  regime: TaxRegime | null
  cityIbgeCode: string | null
  internalIcmsRate: number | null
}

export async function loadFiscalSetupHints(unit: {
  fiscal: UnitFiscal
  address: Address | null
}): Promise<FiscalSetupHints> {
  const regime = isCompanyUnitFiscal(unit.fiscal) ? unit.fiscal.companyProfile.taxRegime : null
  const state = unit.address?.state.trim().toUpperCase() ?? ''
  if (!/^[A-Z]{2}$/.test(state)) return { regime, cityIbgeCode: null, internalIcmsRate: null }
  const db = await sessionDb()
  const [cities, rate] = await Promise.all([
    db.from('ibge_cities').select('code, name').eq('state', state),
    db.from('difal_state_rates').select('internal_rate').eq('state', state).maybeSingle(),
  ])
  return {
    regime,
    cityIbgeCode: unit.address?.cityIbgeCode ?? ibgeCodeFor(must(cities), unit.address?.city ?? ''),
    internalIcmsRate: must(rate)?.internal_rate ?? null,
  }
}
