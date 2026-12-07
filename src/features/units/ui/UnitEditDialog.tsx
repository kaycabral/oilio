'use client'

import { AddressFields } from '@/components/address-fields'
import { appointmentAgenda, unitBusinessHours, type Unit, type UnitHoursMode } from '@/domain'
import { updateUnit } from '@/features/units/adapters/units.actions'
import { BusinessHoursFields } from '@/features/units/ui/BusinessHoursFields'
import { UnitAgendaConfigFields } from '@/features/units/ui/UnitAgendaConfigFields'
import {
  slugBlocksSubmit,
  UnitIdentityFields,
  type SlugState,
} from '@/features/units/ui/UnitIdentityFields'
import { useStepValidity } from '@/hooks/use-step-validity'
import {
  CreateDialog,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldSeparator,
} from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'

export function UnitEditDialog({
  unit,
  open,
  onOpenChange,
}: {
  unit: Unit
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [slugState, setSlugState] = useState<SlugState>({ kind: 'idle' })
  const [mode, setMode] = useState<UnitHoursMode>(unit.agenda.mode)
  const priorAppointment = appointmentAgenda(unit.agenda)
  const { panelRef, isValid, firstInvalidLabel, refresh } = useStepValidity<HTMLDivElement>()
  const submitBlocked = slugBlocksSubmit(slugState)

  function onInteraction() {
    refresh()
    if (!dirty) setDirty(true)
  }

  function onSubmit(formData: FormData) {
    if (pending) return
    setError(null)
    startTransition(async () => {
      const res = await updateUnit(unit.id, formData)
      if (!res.ok) {
        setError(res.error)
        return
      }
      setDirty(false)
      toast.success('Unidade atualizada')
      onOpenChange(false)
      router.refresh()
    })
  }

  return (
    <CreateDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Editar unidade"
      description={unit.name}
      className="sm:max-w-lg"
      onSubmit={onSubmit}
      canSubmit={isValid && !submitBlocked}
      pending={pending}
      submitLabel="Salvar"
      dirty={dirty}
    >
      <div ref={panelRef} onInput={onInteraction} onChange={onInteraction}>
        <FieldGroup>
          <UnitIdentityFields unit={unit} onSlugStateChange={setSlugState} />
          <FieldSeparator />
          <AddressFields defaults={unit.address} simplified numberRequired />
          <FieldSeparator />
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
      </div>
      {error ? <FieldError>{error}</FieldError> : null}
      {!isValid && !pending && !submitBlocked && firstInvalidLabel ? (
        <FieldDescription className="text-right">
          Preencha “{firstInvalidLabel}” para salvar.
        </FieldDescription>
      ) : null}
    </CreateDialog>
  )
}
