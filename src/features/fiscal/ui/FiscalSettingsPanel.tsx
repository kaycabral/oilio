'use client'

import { isCompanyUnitFiscal } from '@/domain'
import { FiscalSection } from '@/features/company/ui/FiscalSection'
import { FormalizeFlow } from '@/features/company/ui/FormalizeFlow'
import { ReceiptLogoField } from '@/features/company/ui/ReceiptLogoField'
import type {
  FiscalSettingsData,
  UnitFiscalSettings,
} from '@/features/fiscal/adapters/load-fiscal-settings'
import { nfceChecklist } from '@/features/fiscal/core/fiscal-setup'
import { FiscalChangedProvider } from '@/features/fiscal/ui/fiscal-changed'
import { ReadyChecklist } from '@/features/fiscal/ui/nfce-fields'
import { NfceRetailSection } from '@/features/fiscal/ui/NfceRetailSection'
import { NfceSettingsSection } from '@/features/fiscal/ui/NfceSettingsSection'
import { NfeSettingsSection } from '@/features/fiscal/ui/NfeSettingsSection'
import { NfseSettingsSection } from '@/features/fiscal/ui/NfseSettingsSection'
import { NormalRegimeSection } from '@/features/fiscal/ui/NormalRegimeSection'
import { SettingsEmpty, SettingsGroup, SettingsStack } from '@cbrl/design'

export type ReceiptLogoData = {
  orgName: string
  receiptLogoUrl: string | null
  publicLogoUrl: string | null
}

export function FiscalSettingsPanel({
  data,
  onChanged,
  receiptLogo,
}: {
  data: FiscalSettingsData
  onChanged: () => void
  receiptLogo?: ReceiptLogoData
}) {
  return (
    <FiscalChangedProvider value={onChanged}>
      <SettingsStack>
        <UnitFiscal
          unit={data.unit}
          canManage={data.canManage}
          onChanged={onChanged}
          receiptLogo={receiptLogo}
        />
      </SettingsStack>
    </FiscalChangedProvider>
  )
}

function UnitFiscal({
  unit,
  canManage,
  onChanged,
  receiptLogo,
}: {
  unit: UnitFiscalSettings | null
  canManage: boolean
  onChanged: () => void
  receiptLogo: ReceiptLogoData | undefined
}) {
  if (!unit) {
    return (
      <SettingsGroup title="Notas fiscais">
        <SettingsEmpty>Nenhuma unidade selecionada.</SettingsEmpty>
      </SettingsGroup>
    )
  }
  if (!isCompanyUnitFiscal(unit.unit.fiscal)) {
    if (canManage) {
      return (
        <FormalizeFlow
          unitId={unit.unit.id}
          unitAddress={unit.unit.address}
          onFormalized={onChanged}
        />
      )
    }
    return (
      <SettingsGroup title="Notas fiscais">
        <SettingsEmpty>
          Esta unidade ainda não tem CNPJ. Quem gerencia a equipe pode formalizá-la aqui.
        </SettingsEmpty>
      </SettingsGroup>
    )
  }
  return (
    <>
      <ReadyChecklist
        items={nfceChecklist(unit.nfce, new Date(), unit.hints.regime, unit.productsWithoutNcm)}
      />
      <NfceSettingsSection
        unitId={unit.unit.id}
        settings={unit.nfce}
        hints={unit.hints}
        state={unit.unit.address.state}
        canManage={canManage}
      />
      <NfceRetailSection unitId={unit.unit.id} settings={unit.nfce} canManage={canManage} />
      <NormalRegimeSection
        unitId={unit.unit.id}
        normalRegime={unit.hints.normalRegime}
        regime={unit.hints.regime}
        canManage={canManage}
      />
      {receiptLogo ? <ReceiptLogoField {...receiptLogo} canManage={canManage} /> : null}
      <NfeSettingsSection unitId={unit.unit.id} settings={unit.nfe} canManage={canManage} />
      <NfseSettingsSection
        orgId={unit.unit.orgId}
        unitId={unit.unit.id}
        settings={unit.nfse}
        hasCertificate={Boolean(unit.nfce?.certificateNotAfter)}
        suggestedCityIbgeCode={unit.hints.cityIbgeCode}
        canManage={canManage}
      />
      <FiscalSection unit={unit.unit} taxIdentity={unit.taxIdentity} />
    </>
  )
}
