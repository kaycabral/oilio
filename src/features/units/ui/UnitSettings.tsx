'use client'

import { AddressFields } from '@/components/address-fields'
import { DeleteAction } from '@/components/destructive/DeleteAction'
import { SettingsSectionSkeleton } from '@/components/skeletons/settings-skeleton'
import { appointmentAgenda, unitBusinessHours, type Unit, type UnitHoursMode } from '@/domain'
import {
  loadOrganizationsSection,
  type OrganizationsSectionData,
} from '@/features/settings/adapters/settings-loaders'
import { deleteUnit, updateUnit } from '@/features/units/adapters/units.actions'
import { BusinessHoursFields } from '@/features/units/ui/BusinessHoursFields'
import { UnitAgendaConfigFields } from '@/features/units/ui/UnitAgendaConfigFields'
import { UnitBookingSettings } from '@/features/units/ui/UnitBookingSettings'
import { UnitGoogleBusinessSettings } from '@/features/units/ui/UnitGoogleBusinessSettings'
import { UnitGoogleReviewSettings } from '@/features/units/ui/UnitGoogleReviewSettings'
import { UnitIdentityFields } from '@/features/units/ui/UnitIdentityFields'
import { useAutosaveForm } from '@/hooks/use-autosave-form'
import {
  FieldGroup,
  FieldSeparator,
  SettingsBlock,
  SettingsEmpty,
  SettingsGroup,
  SettingsItem,
} from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'

type ManagedUnits = Pick<OrganizationsSectionData, 'units' | 'canManage' | 'canDelete'>

function useManagedUnits(enabled: boolean, unit: Unit | null): ManagedUnits | null {
  const [managed, setManaged] = useState<ManagedUnits | null>(null)
  const unitId = unit?.id
  const unitVersion = unit?.updatedAt
  useEffect(() => {
    if (!enabled) return
    let live = true
    void loadOrganizationsSection().then((result) => {
      if (live && result.ok) setManaged(result.data)
    })
    return () => {
      live = false
    }
  }, [enabled, unitId, unitVersion])
  return enabled ? managed : null
}

/**
 * @remarks The active unit, like "Negócio" is the active business: its form,
 * saved like the other settings (on leaving a field; the ✓ on phones), and
 * deleting it at the end. Switching and creating units live in the account
 * menu (desktop) and the business card of the settings (phones).
 */
export function UnitSettings({ unit, manage }: { unit: Unit | null; manage: boolean }) {
  const managed = useManagedUnits(manage, unit)
  if (!unit) {
    return (
      <SettingsGroup title="Unidade">
        <SettingsEmpty>Nenhuma unidade selecionada.</SettingsEmpty>
      </SettingsGroup>
    )
  }
  const full = managed?.units.find((u) => u.id === unit.id)
  if (manage && !full) return <StaleUnit loaded={managed !== null} />
  const canManage = managed?.canManage ?? false
  const canDelete = canManage && (managed?.canDelete ?? false)
  const removable = full?.canDelete ?? false
  return (
    <>
      <UnitForm key={unit.id} unit={full ?? unit} canManage={canManage} />
      {manage ? <UnitBookingSettings unit={full ?? unit} /> : null}
      {manage ? <UnitGoogleReviewSettings unitId={unit.id} canManage={canManage} /> : null}
      {manage ? <UnitGoogleBusinessSettings unitId={unit.id} canManage={canManage} /> : null}
      {canDelete ? <DeleteUnit unit={unit} removable={removable} /> : null}
    </>
  )
}

function StaleUnit({ loaded }: { loaded: boolean }) {
  const router = useRouter()
  useEffect(() => {
    if (loaded) router.refresh()
  }, [loaded, router])
  return <SettingsSectionSkeleton groups={[3, 2]} />
}

function UnitForm({ unit, canManage }: { unit: Unit; canManage: boolean }) {
  const { formProps, error, pending, saveAction } = useAutosaveForm(
    (formData) => updateUnit(unit.id, formData),
    'Unidade atualizada',
  )
  const [mode, setMode] = useState<UnitHoursMode>(unit.agenda.mode)
  const priorAppointment = appointmentAgenda(unit.agenda)
  return (
    <form {...formProps} className="contents" aria-busy={pending}>
      {saveAction}
      <fieldset disabled={!canManage} className="contents">
        <SettingsGroup title="Unidade">
          <SettingsBlock>
            <FieldGroup>
              <UnitIdentityFields unit={unit} />
              {error ? <p className="text-destructive text-sm">{error}</p> : null}
            </FieldGroup>
          </SettingsBlock>
        </SettingsGroup>
        <SettingsGroup>
          <SettingsBlock>
            <AddressFields defaults={unit.address} simplified numberRequired />
          </SettingsBlock>
        </SettingsGroup>
        <SettingsGroup>
          <SettingsBlock>
            <FieldGroup>
              <BusinessHoursFields
                defaults={unitBusinessHours(unit.agenda)}
                mode={mode}
                onModeChange={setMode}
              />
              {mode === 'appointment' ? (
                <>
                  <FieldSeparator />
                  <UnitAgendaConfigFields
                    slotMinutes={priorAppointment?.slotMinutes}
                    cancellationPolicy={priorAppointment?.cancellationPolicy}
                    confirmationTemplates={priorAppointment?.confirmationTemplates}
                    allowRetroactiveAppointments={priorAppointment?.allowRetroactiveAppointments}
                  />
                </>
              ) : null}
            </FieldGroup>
          </SettingsBlock>
        </SettingsGroup>
      </fieldset>
    </form>
  )
}

function DeleteUnit({ unit, removable }: { unit: Unit; removable: boolean }) {
  const router = useRouter()
  return (
    <SettingsGroup>
      <SettingsItem
        label="Excluir unidade"
        description={
          removable
            ? 'Remove a unidade em definitivo.'
            : 'Tem profissional ativo ou agendamento futuro: ela sai das listas, o histórico fica.'
        }
      >
        <DeleteAction
          action={() => deleteUnit(unit.id)}
          title={`Excluir unidade "${unit.name}"?`}
          description={
            removable
              ? 'A unidade será removida em definitivo. Nenhum profissional ativo ou agendamento futuro a referencia.'
              : 'A unidade tem profissional ativo ou agendamento futuro. Ela sai das listas e dos seletores, mas o histórico é preservado.'
          }
          confirmText={unit.name}
          onDeleted={() => router.refresh()}
        />
      </SettingsItem>
    </SettingsGroup>
  )
}
