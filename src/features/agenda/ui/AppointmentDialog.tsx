'use client'

import { SearchCombobox, type SearchComboboxOption } from '@/components/search-combobox'
import {
  fromOrgTime,
  getBusinessHoursForDay,
  hhmmToMinutes,
  minutesToHHmm,
  resolveCatalogItemForUnit,
  type Appointment,
  type BlockSegment,
  type BusinessHours,
  type CatalogServiceItem,
  type Customer,
  type MemberOperation,
  type SlotMinutes,
} from '@/domain'
import { createAppointment, updateAppointment } from '@/features/agenda/adapters/agenda.actions'
import {
  buildAppointmentWhatsappLink,
  endTimeOptions,
  filterGridByBusy,
  gridTimeOptions,
  initialRangeMinutes,
  minutesBetween,
  resolveInitialDateTime,
  resolveStartTimePicker,
} from '@/features/agenda/core/appointment-dialog'
import {
  appointmentPlanHints,
  serviceOptionDetail,
  servicePlanFit,
  type CustomerPlanSummary,
} from '@/features/agenda/core/customer-plan'
import { filterGridByBlocks } from '@/features/agenda/core/grid-slot'
import { startAttendance } from '@/features/orders/adapters/orders.actions'
import { useFormValidity } from '@/hooks/use-form-validity'
import { formatBrazilPhone } from '@cbrl/br/phone'
import {
  Button,
  cn,
  Dialog,
  DialogFooter,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SheetDialogContent,
} from '@cbrl/design'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState, useTransition } from 'react'
import { AppointmentStatusActions, CancelConfirmForm } from './AppointmentStatusActions'
import { AppointmentTimeFields } from './AppointmentTimeFields'
import { CustomerField } from './CustomerField'

const MAIN_FORM_ID = 'appointment-dialog-main-form'
const NO_BLOCKS: readonly BlockSegment[] = []
const NO_PLANS: Record<string, CustomerPlanSummary> = {}

function addMinutes(time: string | undefined, minutes: number): string | undefined {
  if (!time || minutes <= 0) return undefined
  return minutesToHHmm(Math.min(hhmmToMinutes(time) + minutes, 23 * 60 + 59))
}

const SHEET_COPY = {
  edit: {
    title: 'Editar agendamento',
    description: 'Altere os campos para reagendar, ou cancele este agendamento.',
    submit: 'Salvar',
  },
  create: {
    title: 'Novo agendamento',
    description: 'Preencha cliente, serviço, profissional e horário.',
    submit: 'Agendar',
  },
}

function PlanHint({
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

export function AppointmentDialog({
  open,
  onOpenChange,
  unitId,
  memberOperations,
  busyByMemberOperation = {},
  services,
  customers,
  customerPlans = NO_PLANS,
  date,
  timezone,
  appointmentGrid,
  defaultMemberOperationId,
  defaultStartTime,
  defaultEndTime,
  appointment,
  businessName,
  confirmationTemplate,
  selfMemberOperationId = null,
  canRegisterCustomer = true,
  blockSegments = NO_BLOCKS,
  onDurationChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  unitId: string
  memberOperations: MemberOperation[]
  busyByMemberOperation?: Record<string, Appointment[]>
  services: CatalogServiceItem[]
  customers: Customer[]
  customerPlans?: Record<string, CustomerPlanSummary>
  date: string
  timezone: string
  appointmentGrid: {
    slotMinutes: SlotMinutes
    businessHours: BusinessHours
    allowPast?: boolean
  } | null
  defaultMemberOperationId?: string
  defaultStartTime?: string
  defaultEndTime?: string
  appointment?: Appointment | null
  businessName: string
  confirmationTemplate: string
  selfMemberOperationId?: string | null
  canRegisterCustomer?: boolean
  blockSegments?: readonly BlockSegment[]
  onDurationChange?: (minutes: number) => void
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const [customerId, setCustomerId] = useState(appointment?.customerId ?? '')
  const [pickedStartTime, setPickedStartTime] = useState<string | null>(null)
  const [rangeMinutes, setRangeMinutes] = useState<number | null>(null)
  const [freeStart, setFreeStart] = useState('')
  const { formRef, isValid, refresh } = useFormValidity()

  const editMode = appointment !== undefined && appointment !== null

  useEffect(() => {
    if (!open) {
      setError(null)
      setConfirmingCancel(false)
      setPickedStartTime(null)
    }
  }, [open])

  const activeServices = useMemo(() => services.filter((s) => s.active), [services])
  const customerOptions = useMemo<SearchComboboxOption[]>(
    () =>
      [...customers]
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
        .map((c) => ({
          value: c.id,
          label: c.name,
          detail: formatBrazilPhone(c.mobile),
          keywords: [c.mobile],
        })),
    [customers],
  )
  const customerPlan = customerPlans[customerId]
  const serviceOptions = useMemo<SearchComboboxOption[]>(
    () =>
      activeServices.map((s) => ({
        value: s.id,
        label: s.name,
        detail: serviceOptionDetail(
          resolveCatalogItemForUnit(s, unitId).priceCents,
          servicePlanFit(customerPlan, s),
        ),
      })),
    [activeServices, unitId, customerPlan],
  )

  const { date: initialDate, startTime: initialStartTime } = useMemo(
    () => resolveInitialDateTime(appointment, date, defaultStartTime, timezone),
    [appointment, date, defaultStartTime, timezone],
  )

  const initialMemberOperationId =
    selfMemberOperationId ?? appointment?.memberOperationId ?? defaultMemberOperationId ?? ''

  const [selectedDate, setSelectedDate] = useState(initialDate)
  const [selectedServiceId, setSelectedServiceId] = useState(
    appointment?.serviceId ?? activeServices[0]?.id ?? '',
  )
  const [selectedMemberOperationId, setSelectedMemberOperationId] =
    useState(initialMemberOperationId)
  useEffect(() => {
    if (open) {
      setSelectedDate(initialDate)
      setSelectedServiceId(appointment?.serviceId ?? activeServices[0]?.id ?? '')
      setSelectedMemberOperationId(initialMemberOperationId)
      setCustomerId(appointment?.customerId ?? '')
      setRangeMinutes(initialRangeMinutes(appointment, defaultStartTime, defaultEndTime))
      setFreeStart(initialStartTime)
    }
  }, [
    initialStartTime,
    defaultStartTime,
    defaultEndTime,
    appointment,
    open,
    initialDate,
    appointment?.serviceId,
    appointment?.customerId,
    activeServices,
    initialMemberOperationId,
  ])

  const planHints = appointmentPlanHints(
    customerPlan,
    activeServices.find((s) => s.id === selectedServiceId),
  )

  const serviceDuration = useMemo(() => {
    const svc = activeServices.find((s) => s.id === selectedServiceId)
    return svc ? resolveCatalogItemForUnit(svc, unitId).durationMinutes : 0
  }, [activeServices, selectedServiceId, unitId])
  const selectedDuration = rangeMinutes ?? serviceDuration
  useEffect(() => {
    if (open && selectedDuration > 0) onDurationChange?.(selectedDuration)
  }, [open, selectedDuration, onDurationChange])

  const { options: startTimeOptions, defaultValue: startTimeDefault } = useMemo(() => {
    if (!appointmentGrid) return { options: [] as string[], defaultValue: undefined }
    const dayHours = getBusinessHoursForDay(appointmentGrid.businessHours, selectedDate, timezone)
    const grid = gridTimeOptions(
      dayHours,
      appointmentGrid.slotMinutes,
      selectedDuration,
      appointmentGrid.allowPast ? undefined : { date: selectedDate, timezone, nowMs: Date.now() },
    )
    const available = filterGridByBusy(
      grid,
      busyByMemberOperation[selectedMemberOperationId] ?? [],
      {
        date: selectedDate,
        timezone,
        durationMinutes: selectedDuration,
        excludeAppointmentId: appointment?.id ?? null,
      },
    )
    const unblocked =
      selectedDate === date
        ? filterGridByBlocks(available, blockSegments, selectedMemberOperationId, selectedDuration)
        : available
    return resolveStartTimePicker({
      grid: unblocked,
      editMode,
      initialStartTime,
      keepInitial: selectedDate === initialDate,
      preferredStartTime: defaultStartTime,
    })
  }, [
    appointmentGrid,
    selectedDate,
    selectedDuration,
    selectedMemberOperationId,
    busyByMemberOperation,
    appointment?.id,
    initialStartTime,
    initialDate,
    timezone,
    editMode,
    date,
    blockSegments,
    defaultStartTime,
  ])
  const startTime =
    pickedStartTime && startTimeOptions.includes(pickedStartTime)
      ? pickedStartTime
      : startTimeDefault
  const endTime = addMinutes(startTime, selectedDuration)
  const freeEnd = addMinutes(freeStart, selectedDuration) ?? ''
  const endOptions = useMemo(() => {
    if (!appointmentGrid || !startTime) return []
    const options = endTimeOptions({
      startTime,
      slotMinutes: appointmentGrid.slotMinutes,
      dayHours: getBusinessHoursForDay(appointmentGrid.businessHours, selectedDate, timezone),
      busy: busyByMemberOperation[selectedMemberOperationId] ?? [],
      blockSegments: selectedDate === date ? blockSegments : NO_BLOCKS,
      memberOperationId: selectedMemberOperationId,
      date: selectedDate,
      timezone,
      excludeAppointmentId: appointment?.id ?? null,
    })
    return endTime && !options.includes(endTime) ? [...options, endTime] : options
  }, [
    appointmentGrid,
    startTime,
    endTime,
    selectedDate,
    timezone,
    busyByMemberOperation,
    selectedMemberOperationId,
    date,
    blockSegments,
    appointment?.id,
  ])

  const whatsappLink = useMemo(
    () =>
      buildAppointmentWhatsappLink({
        appointment,
        customers,
        services,
        memberOperations,
        timezone,
        confirmationTemplate,
        businessName,
      }),
    [
      appointment,
      customers,
      services,
      memberOperations,
      timezone,
      confirmationTemplate,
      businessName,
    ],
  )

  function onSubmit(formData: FormData) {
    if (pending) return
    setError(null)
    startTransition(async () => {
      const res = editMode
        ? await updateAppointment(appointment.id, formData)
        : await createAppointment(formData)
      if (!res.ok) {
        setError(res.error)
        return
      }
      onOpenChange(false)
      if (!editMode && 'appointmentId' in res && isRetroactive()) {
        const order = await startAttendance(res.appointmentId)
        if (order.ok) {
          router.push(`/orders/${order.orderId}`)
          return
        }
      }
      router.refresh()
    })
  }

  /** @remarks A booking logged after the fact goes straight to its comanda so payment and commission are recorded. */
  function isRetroactive(): boolean {
    if (!startTime) return false
    const min = hhmmToMinutes(startTime)
    const startAt = fromOrgTime(
      { date: selectedDate, hour: Math.floor(min / 60), minute: min % 60 },
      timezone,
    )
    return Date.parse(startAt) < Date.now()
  }

  const canMarkNoShow =
    editMode &&
    appointment.status === 'scheduled' &&
    new Date(appointment.startAt).getTime() <= Date.now()

  const handleClose = () => onOpenChange(false)
  const copy = SHEET_COPY[editMode ? 'edit' : 'create']
  const submitLabel = copy.submit

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <SheetDialogContent
        title={copy.title}
        description={copy.description}
        submit={{ label: submitLabel, disabled: !isValid, pending, form: MAIN_FORM_ID }}
      >
        <form
          id={MAIN_FORM_ID}
          ref={formRef}
          action={onSubmit}
          onInput={refresh}
          onChange={refresh}
          className="flex flex-col gap-3"
        >
          <input type="hidden" name="unitId" value={unitId} />

          <CustomerField
            options={customerOptions}
            value={customerId}
            onValueChange={setCustomerId}
            allowCreate={!editMode && canRegisterCustomer}
          />
          <PlanHint slot="customer-plan" className="-mt-1" text={planHints.customerLine} />

          <div className="flex flex-col gap-1">
            <Label htmlFor="appointment-service" className="text-ui font-medium">
              Serviço
            </Label>
            <SearchCombobox
              id="appointment-service"
              name="serviceId"
              required
              options={serviceOptions}
              value={selectedServiceId}
              onValueChange={setSelectedServiceId}
              placeholder="Selecione…"
              searchPlaceholder="Buscar serviço"
              emptyLabel="Nenhum serviço encontrado."
            />
            <PlanHint slot="service-plan-note" text={planHints.serviceNote} />
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="appointment-memberOperation" className="text-ui font-medium">
              Profissional
            </Label>
            <Select
              name="memberOperationId"
              required
              value={selectedMemberOperationId || undefined}
              onValueChange={setSelectedMemberOperationId}
            >
              <SelectTrigger id="appointment-memberOperation">
                <SelectValue placeholder="Selecione…" />
              </SelectTrigger>
              <SelectContent>
                {(selfMemberOperationId
                  ? memberOperations.filter((p) => p.id === selfMemberOperationId)
                  : memberOperations
                ).map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="appointment-date" className="text-ui font-medium">
              Data
            </Label>
            <Input
              id="appointment-date"
              type="date"
              name="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              required
            />
          </div>

          <AppointmentTimeFields
            start={
              appointmentGrid
                ? { value: startTime, options: startTimeOptions, onChange: setPickedStartTime }
                : { value: freeStart, options: null, onChange: setFreeStart }
            }
            end={
              appointmentGrid
                ? {
                    value: endTime,
                    options: endOptions,
                    disabled: !startTime,
                    onChange: (t) => setRangeMinutes(minutesBetween(startTime, t)),
                  }
                : {
                    value: freeEnd,
                    options: null,
                    min: freeStart,
                    onChange: (t) => setRangeMinutes(minutesBetween(freeStart, t)),
                  }
            }
          />

          {error ? <p className="text-destructive text-ui">{error}</p> : null}
        </form>

        {editMode ? (
          <AppointmentStatusActions
            appointment={appointment}
            whatsappLink={whatsappLink}
            canMarkNoShow={canMarkNoShow}
            onClose={handleClose}
          />
        ) : null}

        <DialogFooter>
          {(() => {
            if (!editMode || appointment?.status !== 'scheduled') return null
            if (confirmingCancel) {
              return (
                <CancelConfirmForm
                  appointmentId={appointment.id}
                  onCancel={() => setConfirmingCancel(false)}
                  onSuccess={handleClose}
                />
              )
            }
            return (
              <Button
                type="button"
                variant="outline"
                className="mr-auto"
                onClick={() => setConfirmingCancel(true)}
                disabled={pending}
              >
                Cancelar agendamento
              </Button>
            )
          })()}
          <Button
            type="button"
            variant="ghost"
            className="max-md:hidden"
            onClick={handleClose}
            disabled={pending}
          >
            Fechar
          </Button>
          <Button
            type="submit"
            form={MAIN_FORM_ID}
            className="max-md:hidden"
            disabled={!isValid}
            pending={pending}
            pendingLabel={editMode ? 'Salvando…' : 'Criando…'}
          >
            {submitLabel}
          </Button>
        </DialogFooter>
      </SheetDialogContent>
    </Dialog>
  )
}
