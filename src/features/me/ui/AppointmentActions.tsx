'use client'

import {
  getBusinessHoursForDay,
  getTodayInOrgTz,
  type AppointmentForOverlap,
  type BusinessHours,
  type CancellationPolicy,
} from '@/domain'
import { filterGridByBusy, gridTimeOptions } from '@/features/agenda/core/appointment-dialog'
import {
  cancelOwnAppointment,
  loadOwnRescheduleBusy,
  rescheduleOwnAppointment,
} from '@/features/me/adapters/appointments.actions'
import type { Badge } from '@cbrl/design'
import {
  Button,
  Dialog,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SheetDialogContent,
} from '@cbrl/design'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, useTransition, type ComponentProps } from 'react'
import { toast } from 'sonner'

export type RescheduleConfig = {
  slotMinutes: number
  businessHours: BusinessHours | null
  timezone: string
  durationMinutes: number
}

export type AppointmentRowData = {
  orgId: string
  orgSlug: string
  unitSlug: string | null
  appointmentId: string
  serviceName: string
  memberOperationName: string
  unitName: string
  startAtLabel: string
  endAtLabel: string
  priceLabel: string
  status: 'scheduled' | 'in_service' | 'completed' | 'cancelled' | 'no_show'
  canCancel: boolean
  cancelReason: string | null
  cancellationPolicy: CancellationPolicy
  reschedule: RescheduleConfig | null
}

function ReschedulePanel({
  data,
  config,
  onDone,
  onError,
}: {
  data: AppointmentRowData
  config: RescheduleConfig
  onDone: () => void
  onError: (message: string) => void
}) {
  const [pending, startTransition] = useTransition()
  const today = getTodayInOrgTz(config.timezone)
  const [date, setDate] = useState(today)
  const [startTime, setStartTime] = useState('')
  const [busy, setBusy] = useState<AppointmentForOverlap[]>([])

  useEffect(() => {
    let cancelled = false
    if (!date) {
      setBusy([])
      return
    }
    void loadOwnRescheduleBusy({
      orgId: data.orgId,
      appointmentId: data.appointmentId,
      date,
    }).then((res) => {
      if (!cancelled) setBusy(res.ok ? res.busy : [])
    })
    return () => {
      cancelled = true
    }
  }, [data.orgId, data.appointmentId, date])

  const timeOptions = useMemo(() => {
    if (!date) return []
    const dayHours = getBusinessHoursForDay(config.businessHours, date, config.timezone)
    const grid = gridTimeOptions(dayHours, config.slotMinutes, config.durationMinutes)
    return filterGridByBusy(grid, busy, {
      date,
      timezone: config.timezone,
      durationMinutes: config.durationMinutes,
      excludeAppointmentId: data.appointmentId,
    })
  }, [config, date, busy, data.appointmentId])

  function onConfirm() {
    onError('')
    startTransition(async () => {
      const res = await rescheduleOwnAppointment({
        orgId: data.orgId,
        appointmentId: data.appointmentId,
        date,
        startTime,
      })
      if (!res.ok) {
        onError(res.error)
        return
      }
      onDone()
    })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`reschedule-date-${data.appointmentId}`} className="text-xs">
            Nova data
          </Label>
          <Input
            id={`reschedule-date-${data.appointmentId}`}
            type="date"
            min={today}
            value={date}
            onChange={(e) => {
              setDate(e.target.value)
              setStartTime('')
            }}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`reschedule-time-${data.appointmentId}`} className="text-xs">
            Novo horário
          </Label>
          <Select value={startTime} onValueChange={setStartTime}>
            <SelectTrigger id={`reschedule-time-${data.appointmentId}`}>
              <SelectValue placeholder="Selecione…" />
            </SelectTrigger>
            <SelectContent>
              {timeOptions.length === 0 ? (
                <SelectItem value="__none" disabled>
                  Sem horários nesse dia
                </SelectItem>
              ) : (
                timeOptions.map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))
              )}
            </SelectContent>
          </Select>
        </div>
      </div>
      <Button
        type="button"
        size="sm"
        onClick={onConfirm}
        disabled={!startTime}
        pending={pending}
        pendingLabel="Reagendando…"
      >
        Confirmar novo horário
      </Button>
    </div>
  )
}

export function AppointmentActions({ data }: { data: AppointmentRowData }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [rescheduling, setRescheduling] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const cancelTitle = data.canCancel ? undefined : (data.cancelReason ?? undefined)
  const rescheduleHref = data.unitSlug
    ? (`/${data.orgSlug}/${data.unitSlug}` as const)
    : (`/${data.orgSlug}` as const)

  function onCancel() {
    if (!confirm('Cancelar este agendamento?')) return
    startTransition(async () => {
      const res = await cancelOwnAppointment({
        orgId: data.orgId,
        appointmentId: data.appointmentId,
      })
      if (!res.ok) {
        toast.error(res.error)
        return
      }
      router.refresh()
    })
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onCancel}
        disabled={!data.canCancel}
        pending={pending}
        pendingLabel="Cancelando…"
        title={cancelTitle}
      >
        Cancelar
      </Button>
      {data.reschedule ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setRescheduling(true)}
          disabled={pending || !data.canCancel}
          title={cancelTitle}
        >
          Reagendar
        </Button>
      ) : (
        <Button asChild variant="ghost" size="sm">
          <Link href={rescheduleHref}>Reagendar</Link>
        </Button>
      )}
      {!data.canCancel && data.cancelReason ? (
        <span className="text-muted-foreground text-xs">{data.cancelReason}</span>
      ) : null}
      {data.reschedule ? (
        <Dialog
          open={rescheduling}
          onOpenChange={(next) => {
            setRescheduling(next)
            setError(null)
          }}
        >
          <SheetDialogContent title="Reagendar" description="Escolha a nova data e o novo horário.">
            <ReschedulePanel
              data={data}
              config={data.reschedule}
              onError={(m) => setError(m || null)}
              onDone={() => {
                setRescheduling(false)
                router.refresh()
              }}
            />
            {error ? (
              <p role="alert" className="text-destructive text-ui">
                {error}
              </p>
            ) : null}
          </SheetDialogContent>
        </Dialog>
      ) : null}
    </>
  )
}

export const APPOINTMENT_STATUS_LABEL: Record<AppointmentRowData['status'], string> = {
  scheduled: 'Agendado',
  in_service: 'Em atendimento',
  completed: 'Concluído',
  cancelled: 'Cancelado',
  no_show: 'Não compareceu',
}

type BadgeVariant = NonNullable<ComponentProps<typeof Badge>['variant']>

export const APPOINTMENT_STATUS_TONE: Record<AppointmentRowData['status'], BadgeVariant> = {
  scheduled: 'info',
  in_service: 'warning',
  completed: 'success',
  cancelled: 'secondary',
  no_show: 'warning',
}
