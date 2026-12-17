import { Breadcrumbs } from '@/components/breadcrumbs'
import { isCompanyUnitFiscal, isUnitBookable } from '@/domain'
import { FiscalSection } from '@/features/company/ui/FiscalSection'
import { FormalizeFlow } from '@/features/company/ui/FormalizeFlow'
import { loadFiscalSetupHints } from '@/features/fiscal/adapters/load-fiscal-setup'
import { loadNfceSettings } from '@/features/fiscal/adapters/load-nfce'
import { loadNfeSettings } from '@/features/fiscal/adapters/load-nfe'
import { loadNfseSettings } from '@/features/fiscal/adapters/load-nfse'
import { NfceRetailSection } from '@/features/fiscal/ui/NfceRetailSection'
import { NfceSettingsSection } from '@/features/fiscal/ui/NfceSettingsSection'
import { NfeSettingsSection } from '@/features/fiscal/ui/NfeSettingsSection'
import { NfseSettingsSection } from '@/features/fiscal/ui/NfseSettingsSection'
import { loadUnitForEdit } from '@/features/units/adapters/load-units'
import { UnitAgendaSettings } from '@/features/units/ui/UnitAgendaSettings'
import { UnitBookingQr } from '@/features/units/ui/UnitBookingQr'
import { UnitPageHeader } from '@/features/units/ui/UnitPageHeader'
import { UnitPublishCard } from '@/features/units/ui/UnitPublishCard'
import { toRoute } from '@/shared/routes'
import { Main } from '@cbrl/design'
import { connection } from 'next/server'

export default async function EditUnitPage({ params }: { params: Promise<{ id: string }> }) {
  await connection()
  const { id } = await params
  const { orgId, unit, org, unitTaxIdentity, canFormalize } = await loadUnitForEdit(id)
  const [nfceSettings, nfseSettings, nfeSettings, setupHints] = isCompanyUnitFiscal(unit.fiscal)
    ? await Promise.all([
        loadNfceSettings(orgId, unit.id),
        loadNfseSettings(orgId, unit.id),
        loadNfeSettings(orgId, unit.id),
        loadFiscalSetupHints(unit),
      ])
    : [null, null, null, null]

  function fiscalBlock() {
    if (isCompanyUnitFiscal(unit.fiscal)) {
      return (
        <>
          <FiscalSection unit={unit} taxIdentity={unitTaxIdentity} />
          <NfceSettingsSection
            unitId={unit.id}
            settings={nfceSettings}
            hints={setupHints ?? { regime: null, cityIbgeCode: null, internalIcmsRate: null }}
            canManage={canFormalize}
          />
          <NfceRetailSection unitId={unit.id} settings={nfceSettings} canManage={canFormalize} />
          <NfeSettingsSection unitId={unit.id} settings={nfeSettings} canManage={canFormalize} />
          <NfseSettingsSection
            unitId={unit.id}
            settings={nfseSettings}
            suggestedCityIbgeCode={setupHints?.cityIbgeCode ?? null}
            canManage={canFormalize}
          />
        </>
      )
    }
    if (canFormalize) return <FormalizeFlow unitId={unit.id} unitAddress={unit.address} />
    return null
  }

  return (
    <Main width="narrow">
      <Breadcrumbs
        crumbs={[
          { label: 'Negócios', href: toRoute('/organizations') },
          { label: unit.name, href: null },
        ]}
      />
      <UnitPageHeader unit={unit} />

      <UnitAgendaSettings unit={unit} />

      {fiscalBlock()}

      <UnitPublishCard orgId={orgId} unitId={unit.id} mode={unit.agenda.mode} />

      {isUnitBookable(unit) && org?.slug ? (
        <UnitBookingQr orgSlug={org.slug} unitSlug={unit.slug} unitName={unit.name} />
      ) : null}
    </Main>
  )
}
