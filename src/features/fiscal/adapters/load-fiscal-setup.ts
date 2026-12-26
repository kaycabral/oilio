import { isCompanyUnitFiscal, type Address, type TaxRegime, type UnitFiscal } from '@/domain'
import { isNormalRegime, type NormalRegime } from '@/features/fiscal/core/derived-taxation'
import { ibgeCodeFor } from '@/features/fiscal/core/fiscal-setup'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import 'server-only'

export type FiscalSetupHints = {
  regime: TaxRegime | null
  cityIbgeCode: string | null
  normalRegime: NormalRegime | null
}

async function loadCityIbgeCode(address: Address | null): Promise<string | null> {
  const state = address?.state.trim().toUpperCase() ?? ''
  if (!/^[A-Z]{2}$/.test(state)) return null
  const db = await sessionDb()
  const cities = must(await db.from('ibge_cities').select('code, name').eq('state', state))
  return address?.cityIbgeCode ?? ibgeCodeFor(cities, address?.city ?? '')
}

async function loadNormalRegime(orgId: string, unitId: string): Promise<NormalRegime | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('units')
      .select('normal_regime')
      .eq('org_id', orgId)
      .eq('id', unitId)
      .maybeSingle(),
  )
  const value = row?.normal_regime ?? null
  return value !== null && isNormalRegime(value) ? value : null
}

export async function loadFiscalSetupHints(unit: {
  id: string
  orgId: string
  fiscal: UnitFiscal
  address: Address | null
}): Promise<FiscalSetupHints> {
  const regime = isCompanyUnitFiscal(unit.fiscal) ? unit.fiscal.companyProfile.taxRegime : null
  const [cityIbgeCode, normalRegime] = await Promise.all([
    loadCityIbgeCode(unit.address),
    loadNormalRegime(unit.orgId, unit.id),
  ])
  return { regime, cityIbgeCode, normalRegime }
}
