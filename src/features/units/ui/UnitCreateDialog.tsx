'use client'

import { AddressFields } from '@/components/address-fields'
import { type UnitHoursMode } from '@/domain'
import {
  createUnit,
  getUnitAdditionCostPreview,
  trackUnitWizardEvent,
} from '@/features/units/adapters/units.actions'
import { defaultFirstUnitHours } from '@/features/units/core/unit-defaults'
import { BusinessHoursFields } from '@/features/units/ui/BusinessHoursFields'
import { UnitAgendaConfigFields } from '@/features/units/ui/UnitAgendaConfigFields'
import {
  slugBlocksSubmit,
  UnitIdentityFields,
  type SlugState,
} from '@/features/units/ui/UnitIdentityFields'
import {
  reviewSummaryFromForm,
  UnitReviewPanel,
  type ReviewSummary,
} from '@/features/units/ui/UnitReviewPanel'
import { useStepValidity } from '@/hooks/use-step-validity'
import type { UnitAdditionCost } from '@/shared/billing/unit-cost-preview'
import { useOrg } from '@/shared/org/org-context'
import { CreateDialog, FieldDescription, FieldError, FieldGroup } from '@cbrl/design'
import { useEffect, useMemo, useRef, useState, useTransition } from 'react'

export type WizardStepId = 'identity' | 'address' | 'hours' | 'agenda' | 'review'

const STEP_LABELS: Record<WizardStepId, string> = {
  identity: 'Identidade',
  address: 'Endereço',
  hours: 'Funcionamento',
  agenda: 'Agenda',
  review: 'Revisão',
}

export function wizardSteps(mode: UnitHoursMode | null): WizardStepId[] {
  return mode === 'appointment'
    ? ['identity', 'address', 'hours', 'agenda', 'review']
    : ['identity', 'address', 'hours', 'review']
}

function useUnitAdditionCost(): UnitAdditionCost | null {
  const [cost, setCost] = useState<UnitAdditionCost | null>(null)
  useEffect(() => {
    let cancelled = false
    void getUnitAdditionCostPreview()
      .then((res) => {
        if (!cancelled) setCost(res.ok ? res.cost : { charged: true, preview: null })
      })
      .catch(() => {
        if (!cancelled) setCost({ charged: true, preview: null })
      })
    return () => {
      cancelled = true
    }
  }, [])
  return cost
}

export function UnitCreateDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { org } = useOrg()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<UnitHoursMode | null>(null)
  const [activeStep, setActiveStep] = useState<WizardStepId>('identity')
  const [dirty, setDirty] = useState(false)
  const [slugState, setSlugState] = useState<SlugState>({ kind: 'idle' })
  const [summary, setSummary] = useState<ReviewSummary | null>(null)
  const [costAccepted, setCostAccepted] = useState(false)
  const [defaultHours] = useState(defaultFirstUnitHours)
  const cost = useUnitAdditionCost()
  const panelsRef = useRef<HTMLDivElement | null>(null)
  const submittedRef = useRef(false)
  const lastStepRef = useRef<WizardStepId>('identity')
  lastStepRef.current = activeStep

  const steps = useMemo(() => wizardSteps(mode), [mode])
  const activeIndex = steps.indexOf(activeStep)

  useEffect(() => {
    let opened = false
    const openedAt = setTimeout(() => {
      opened = true
      void trackUnitWizardEvent({ event: 'opened' })
    }, 0)
    return () => {
      clearTimeout(openedAt)
      if (!opened || submittedRef.current) return
      void trackUnitWizardEvent({ event: 'abandoned', lastStep: lastStepRef.current })
    }
  }, [])

  const identity = useStepValidity<HTMLDivElement>()
  const address = useStepValidity<HTMLDivElement>()
  const hours = useStepValidity<HTMLDivElement>()
  const agenda = useStepValidity<HTMLDivElement>()

  const stepValidity: Record<
    WizardStepId,
    ReturnType<typeof useStepValidity<HTMLDivElement>> | null
  > = {
    identity,
    address,
    hours,
    agenda: mode === 'appointment' ? agenda : null,
    review: null,
  }

  const slugBlocked = slugBlocksSubmit(slugState)
  const modeBlocked = mode === null
  const costBlocked = cost === null || (cost.charged && !costAccepted)
  const current = stepValidity[activeStep]
  const currentValid =
    (current === null || current.isValid) &&
    !(activeStep === 'identity' && slugBlocked) &&
    !(activeStep === 'hours' && modeBlocked)
  const allValid =
    !slugBlocked &&
    !modeBlocked &&
    steps.every((s) => {
      const v = stepValidity[s]
      return v === null || v.isValid
    })

  function refreshAll() {
    identity.refresh()
    address.refresh()
    hours.refresh()
    agenda.refresh()
  }

  function onFormInteraction() {
    refreshAll()
    if (!dirty) setDirty(true)
  }

  function goTo(index: number) {
    const target = steps[index]
    if (!target) return
    if (index > activeIndex) {
      void trackUnitWizardEvent({ event: 'step_completed', step: activeStep, mode })
    }
    const form = panelsRef.current?.closest('form')
    if (target === 'review' && form) {
      setSummary(reviewSummaryFromForm(form, org.slug, mode))
    }
    setActiveStep(target)
    refreshAll()
  }

  function goToStepId(step: WizardStepId) {
    const index = steps.indexOf(step)
    if (index >= 0) goTo(index)
  }

  function onModeChange(next: UnitHoursMode) {
    setMode(next)
    if (activeStep === 'agenda' && next !== 'appointment') setActiveStep('hours')
  }

  function onSubmit(formData: FormData) {
    if (pending) return
    setError(null)
    submittedRef.current = true
    startTransition(async () => {
      const res = await createUnit(formData)
      if (res && !res.ok) {
        submittedRef.current = false
        setError(res.error)
        return
      }
      setDirty(false)
      onOpenChange(false)
    })
  }

  function stepHint(): string | null {
    if (currentValid) return null
    if (activeStep === 'hours' && modeBlocked) return 'Escolha como a unidade atende pra continuar.'
    if (!current?.firstInvalidLabel) return null
    return `Preencha “${current.firstInvalidLabel}” para continuar.`
  }
  const hint = stepHint()

  return (
    <CreateDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Nova unidade"
      description="Onde você atende. Você pode editar depois."
      className="sm:max-w-lg"
      onSubmit={onSubmit}
      canSubmit={allValid && !costBlocked}
      pending={pending}
      submitLabel={cost?.charged === true ? 'Confirmar e criar unidade' : 'Criar unidade'}
      pendingLabel="Criando…"
      dirty={dirty}
      discard={{
        title: 'Descartar unidade?',
        description: 'Você preencheu dados que ainda não foram salvos. Fechar agora descarta tudo.',
      }}
      steps={{
        labels: steps.map((s) => STEP_LABELS[s]),
        active: activeIndex,
        onActiveChange: goTo,
        canAdvance: currentValid,
      }}
    >
      <div
        ref={panelsRef}
        className="contents"
        onInput={onFormInteraction}
        onChange={onFormInteraction}
      >
        <div ref={identity.panelRef} hidden={activeStep !== 'identity'}>
          <FieldGroup>
            <UnitIdentityFields onSlugStateChange={setSlugState} />
          </FieldGroup>
        </div>

        <div ref={address.panelRef} hidden={activeStep !== 'address'}>
          <FieldGroup>
            <AddressFields defaults={null} simplified numberRequired />
          </FieldGroup>
        </div>

        <div ref={hours.panelRef} hidden={activeStep !== 'hours'}>
          <FieldGroup>
            <BusinessHoursFields defaults={defaultHours} mode={mode} onModeChange={onModeChange} />
          </FieldGroup>
        </div>

        <div ref={agenda.panelRef} hidden={activeStep !== 'agenda'}>
          <FieldGroup>
            <UnitAgendaConfigFields />
          </FieldGroup>
        </div>

        <div hidden={activeStep !== 'review'}>
          {summary ? (
            <UnitReviewPanel
              summary={summary}
              cost={cost}
              costAccepted={costAccepted}
              onCostAcceptedChange={(accepted) => {
                setCostAccepted(accepted)
                if (accepted) void trackUnitWizardEvent({ event: 'cost_acknowledged' })
              }}
              onEditStep={goToStepId}
            />
          ) : null}
        </div>
      </div>

      {error ? <FieldError>{error}</FieldError> : null}
      {hint ? <FieldDescription className="text-right">{hint}</FieldDescription> : null}
    </CreateDialog>
  )
}
