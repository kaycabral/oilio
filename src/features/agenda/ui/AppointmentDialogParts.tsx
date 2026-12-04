'use client'

import { type Appointment, hhmmToMinutes, type MemberOperation, minutesToHHmm } from '@/domain'
import { QUICK_BLOCK_REASON_MAX } from '@/features/agenda/core/quick-block'
import {
  Button,
  cn,
  Input,
  Label,
  SegmentedControl,
  SegmentedControlItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'
import { CancelConfirmForm } from './AppointmentStatusActions'

export type DialogMode = 'appointment' | 'block'

export function DialogModeSwitch({
  mode,
  onModeChange,
}: {
  mode: DialogMode
  onModeChange: (mode: DialogMode) => void
}) {
  return (
    <SegmentedControl
      value={mode}
      onValueChange={(value) => onModeChange(value === 'block' ? 'block' : 'appointment')}
      aria-label="Tipo"
      className="w-full"
    >
      <SegmentedControlItem value="appointment" className="flex-1">
        Agendamento
      </SegmentedControlItem>
      <SegmentedControlItem value="block" className="flex-1">
        Bloqueio
      </SegmentedControlItem>
    </SegmentedControl>
  )
}

export function BlockReasonField() {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor="block-reason" className="text-ui font-medium">
        Motivo <span className="text-muted-foreground font-normal">(opcional)</span>
      </Label>
      <Input
        id="block-reason"
        name="reason"
        maxLength={QUICK_BLOCK_REASON_MAX}
        autoComplete="off"
      />
    </div>
  )
}

export function MemberOperationField({
  memberOperations,
  selfMemberOperationId,
  value,
  onValueChange,
}: {
  memberOperations: MemberOperation[]
  selfMemberOperationId: string | null
  value: string
  onValueChange: (value: string) => void
}) {
  const options = selfMemberOperationId
    ? memberOperations.filter((p) => p.id === selfMemberOperationId)
    : memberOperations
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor="appointment-memberOperation" className="text-ui font-medium">
        Profissional
      </Label>
      <Select
        name="memberOperationId"
        required
        value={value || undefined}
        onValueChange={onValueChange}
      >
        <SelectTrigger id="appointment-memberOperation">
          <SelectValue placeholder="Selecione…" />
        </SelectTrigger>
        <SelectContent>
          {options.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export function CancelAppointmentAction({
  appointment,
  confirming,
  onConfirmingChange,
  onCancelled,
  disabled,
}: {
  appointment: Appointment | null | undefined
  confirming: boolean
  onConfirmingChange: (confirming: boolean) => void
  onCancelled: () => void
  disabled: boolean
}) {
  if (appointment?.status !== 'scheduled') return null
  if (confirming) {
    return (
      <CancelConfirmForm
        appointmentId={appointment.id}
        onCancel={() => onConfirmingChange(false)}
        onSuccess={onCancelled}
      />
    )
  }
  return (
    <Button
      type="button"
      variant="outline"
      className="mr-auto"
      onClick={() => onConfirmingChange(true)}
      disabled={disabled}
    >
      Cancelar agendamento
    </Button>
  )
}

export function addMinutes(time: string | undefined, minutes: number): string | undefined {
  if (!time || minutes <= 0) return undefined
  return minutesToHHmm(Math.min(hhmmToMinutes(time) + minutes, 23 * 60 + 59))
}

export function dialogVariant(editMode: boolean, blocking: boolean): keyof typeof SHEET_COPY {
  if (editMode) return 'edit'
  return blocking ? 'block' : 'create'
}

export const SHEET_COPY = {
  edit: {
    title: 'Editar agendamento',
    description: 'Altere os campos para reagendar, ou cancele este agendamento.',
    submit: 'Salvar',
    pending: 'Salvando…',
  },
  create: {
    title: 'Novo agendamento',
    description: 'Preencha cliente, serviço, profissional e horário.',
    submit: 'Agendar',
    pending: 'Criando…',
  },
  block: {
    title: 'Bloquear horário',
    description: 'Reserve o tempo na agenda para ninguém marcar por cima.',
    submit: 'Bloquear',
    pending: 'Bloqueando…',
  },
}

export function PlanHint({
  slot,
  text,
  className,
}: {
  slot: string
  text: string | null
  className?: string
}) {
  if (!text) return null
  return (
    <p data-slot={slot} className={cn('text-muted-foreground text-xs', className)}>
      {text}
    </p>
  )
}
