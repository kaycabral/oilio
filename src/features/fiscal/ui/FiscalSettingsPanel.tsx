'use client'

import { isCompanyUnitFiscal } from '@/domain'
import { FiscalSection } from '@/features/company/ui/FiscalSection'
import { FormalizeFlow } from '@/features/company/ui/FormalizeFlow'
import type {
  FiscalSettingsData,
  UnitFiscalSettings,
} from '@/features/fiscal/adapters/load-fiscal-settings'
import { nfceChecklist } from '@/features/fiscal/core/fiscal-setup'
import { DifalRatesSection } from '@/features/fiscal/ui/DifalRatesSection'
import { FiscalChangedProvider } from '@/features/fiscal/ui/fiscal-changed'
import { ReadyChecklist } from '@/features/fiscal/ui/NfceAdvancedFields'
import { NfceRetailSection } from '@/features/fiscal/ui/NfceRetailSection'
import { NfceSettingsSection } from '@/features/fiscal/ui/NfceSettingsSection'
import { NfeSettingsSection } from '@/features/fiscal/ui/NfeSettingsSection'
import { NfseSettingsSection } from '@/features/fiscal/ui/NfseSettingsSection'
import {
  SettingsEmpty,
  SettingsGroup,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@cbrl/design'

export type FiscalPanelTab = 'unit' | 'registry'

export function FiscalSettingsPanel({
  data,
  tab,
  onTabChange,
  onChanged,
}: {
  data: FiscalSettingsData
  tab: FiscalPanelTab
  onTabChange: (tab: FiscalPanelTab) => void
  onChanged: () => void
}) {
  return (
    <FiscalChangedProvider value={onChanged}>
      <Tabs
        value={tab}
        onValueChange={(value) => onTabChange(value === 'registry' ? 'registry' : 'unit')}
        className="gap-6"
      >
        <TabsList>
          <TabsTrigger value="unit">Esta unidade</TabsTrigger>
          <TabsTrigger value="registry">Do negócio</TabsTrigger>
        </TabsList>
        <TabsContent value="unit" className="flex flex-col gap-6">
          <UnitFiscal unit={data.unit} canManage={data.canManage} onChanged={onChanged} />
        </TabsContent>
        <TabsContent value="registry" className="flex flex-col gap-6">
          <p className="text-muted-foreground text-sm">Valem para todas as unidades do negócio.</p>
          <DifalRatesSection rates={data.difalRates} canManage={data.canManage} />
        </TabsContent>
      </Tabs>
    </FiscalChangedProvider>
  )
}

function UnitFiscal({
  unit,
  canManage,
  onChanged,
}: {
  unit: UnitFiscalSettings | null
  canManage: boolean
  onChanged: () => void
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
      <ReadyChecklist items={nfceChecklist(unit.nfce, new Date(), unit.hints.regime)} />
      <NfceSettingsSection
        unitId={unit.unit.id}
        settings={unit.nfce}
        hints={unit.hints}
        canManage={canManage}
      />
      <NfceRetailSection unitId={unit.unit.id} settings={unit.nfce} canManage={canManage} />
      <NfeSettingsSection unitId={unit.unit.id} settings={unit.nfe} canManage={canManage} />
      <NfseSettingsSection
        unitId={unit.unit.id}
        settings={unit.nfse}
        suggestedCityIbgeCode={unit.hints.cityIbgeCode}
        canManage={canManage}
      />
      <FiscalSection unit={unit.unit} taxIdentity={unit.taxIdentity} />
    </>
  )
}
