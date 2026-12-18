'use client'

import {
  getTodayInOrgTz,
  shiftDateInOrgTz,
  type Appointment,
  type BlockSegment,
  type CatalogServiceItem,
  type Customer,
  type HoursRange,
  type MemberOperation,
  type SlotMinutes,
  type Unit,
} from '@/domain'
import { createQuickBlock } from '@/features/agenda/adapters/quick-block.actions'
import { type AppointmentOrderLink } from '@/features/agenda/core/checkout-state'
import type { CustomerPlanSummary } from '@/features/agenda/core/customer-plan'
import type { OfflineAgenda } from '@/features/agenda/core/offline-agenda'
import { settingsUrl } from '@/features/settings/core/settings-sections'
import { NewUnitButton } from '@/features/units/ui/NewUnitButton'
import { toRoute } from '@/shared/routes'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  DatePickerButton,
  EmptyState,
  PageHeader,
} from '@cbrl/design'
import { CalendarDays, Plus } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { AgendaBlockActions } from './AgendaBlockActions'
import { appointmentCheckout, ToChargeChip, useNowMs, useToChargeIds } from './AgendaCheckout'
import { AgendaGrid, type AgendaBlockPick, type AgendaRange, type AgendaSlot } from './AgendaGrid'
import { AppointmentDialog } from './AppointmentDialog'
import { OfflineAgendaSaver } from './OfflineAgendaSaver'
import { useAgendaLiveUpdates } from './use-agenda-live-updates'
import { useMoveAppointment } from './use-move-appointment'
import { useSettledStatuses } from './use-settled-statuses'

function isoToLocalDate(iso: string): Date {
  const [y = 1970, m = 1, d = 1] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function localDateToIso(day: Date): string {
  const mm = String(day.getMonth() + 1).padStart(2, '0')
  const dd = String(day.getDate()).padStart(2, '0')
  return `${day.getFullYear()}-${mm}-${dd}`
}

function formatDateLabel(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`)
  return d.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export type AgendaViewProps = {
  date: string
  showCancelled: boolean
  timezone: string
  slotMinutes: SlotMinutes
  units: Unit[]
  activeUnitId: string | null
  memberOperations: MemberOperation[]
  appointments: Appointment[]
  busyByMemberOperation: Record<string, Appointment[]>
  customersById: Record<string, Customer>
  servicesById: Record<string, CatalogServiceItem>
  dayHours: readonly HoursRange[]
  hasBusinessHours: boolean
  blockSegments: readonly BlockSegment[]
  services: CatalogServiceItem[]
  customers: Customer[]
  customerPlans: Record<string, CustomerPlanSummary>
  businessName: string
  confirmationTemplate: string
  canManage: boolean
  selfMemberOperationId: string | null
  canManageCustomers: boolean
  memberOperationMissing: boolean
  orderLinks: Record<string, AppointmentOrderLink>
  canCharge: boolean
  offlineAgenda?: OfflineAgenda | null
}

export function AgendaView({
  date,
  showCancelled,
  timezone,
  slotMinutes,
  units,
  activeUnitId,
  memberOperations,
  appointments,
  busyByMemberOperation,
  customersById,
  servicesById,
  dayHours,
  hasBusinessHours,
  blockSegments,
  services,
  customers,
  customerPlans,
  businessName,
  confirmationTemplate,
  canManage,
  selfMemberOperationId,
  canManageCustomers,
  memberOperationMissing,
  orderLinks,
  canCharge,
  offlineAgenda = null,
}: AgendaViewProps) {
  const router = useRouter()
  const today = getTodayInOrgTz(timezone)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selectedAppointment, setSelectedAppointment] = useState<Appointment | null>(null)
  const [selectedSlot, setSelectedSlot] = useState<AgendaSlot | null>(null)
  const [slotDuration, setSlotDuration] = useState<number | null>(null)
  const [selectedBlock, setSelectedBlock] = useState<AgendaBlockPick | null>(null)
  const [convertingBlockId, setConvertingBlockId] = useState<string | null>(null)
  const canCreate = activeUnitId !== null && memberOperations.length > 0 && services.length > 0
  useAgendaLiveUpdates(activeUnitId)
  const settled = useSettledStatuses(appointments)
  const moving = useMoveAppointment(
    settled.appointments,
    date,
    timezone,
    (id) => memberOperations.find((p) => p.id === id)?.name ?? '',
  )
  const [nowAligned, setNowAligned] = useState(true)
  const [scrollToNowKey, setScrollToNowKey] = useState(0)
  const atNow = date === today && nowAligned
  const [highlightToCharge, setHighlightToCharge] = useState(false)
  const nowMs = useNowMs()
  const toChargeIds = useToChargeIds(settled.appointments, orderLinks, nowMs)

  function goToNow() {
    if (date === today) setScrollToNowKey((k) => k + 1)
    else navigate({ date: today })
  }

  const appointmentGrid = useMemo(() => {
    const active = units.find((u) => u.id === activeUnitId)
    if (!active || active.agenda.mode !== 'appointment') return null
    return {
      slotMinutes: active.agenda.slotMinutes,
      businessHours: active.agenda.businessHours,
      allowPast: active.agenda.allowRetroactiveAppointments === true,
    }
  }, [units, activeUnitId])

  function openCreateDialog() {
    setSelectedAppointment(null)
    setSelectedSlot(null)
    setConvertingBlockId(null)
    setDialogOpen(true)
  }

  async function blockRange(range: AgendaRange): Promise<boolean> {
    if (!activeUnitId) return false
    const formData = new FormData()
    formData.set('unitId', activeUnitId)
    formData.set('memberOperationId', range.memberOperationId)
    formData.set('date', date)
    formData.set('startTime', range.startTime)
    formData.set('endTime', range.endTime)
    const res = await createQuickBlock(formData)
    if (!res.ok) {
      toast.error(res.error)
      return false
    }
    toast.success(`Bloqueado das ${range.startTime} às ${range.endTime}`)
    router.refresh()
    return true
  }

  function convertBlock(block: AgendaBlockPick) {
    setSelectedBlock(null)
    setSelectedAppointment(null)
    setSelectedSlot({
      memberOperationId: block.memberOperationId,
      startTime: block.startTime,
      endTime: block.endTime,
    })
    setConvertingBlockId(block.blockId)
    setDialogOpen(true)
  }

  function openSlotDialog(slot: AgendaSlot) {
    setSelectedAppointment(null)
    setConvertingBlockId(null)
    setSelectedSlot(slot)
    setDialogOpen(true)
  }

  function openEditDialog(appointment: Appointment) {
    setSelectedAppointment(appointment)
    setSelectedSlot(null)
    setDialogOpen(true)
  }

  function handleDialogChange(open: boolean) {
    setDialogOpen(open)
    if (!open) {
      setSelectedAppointment(null)
      setSelectedSlot(null)
      setConvertingBlockId(null)
    }
  }

  function navigate(next: { date?: string; showCancelled?: boolean }) {
    const sp = new URLSearchParams()
    sp.set('date', next.date ?? date)
    if (next.showCancelled ?? showCancelled) sp.set('showCancelled', '1')
    router.push(`/agenda?${sp.toString()}`)
  }

  function openSale(orderId: string) {
    handleDialogChange(false)
    router.push(`/orders/${orderId}`)
  }

  const checkout = appointmentCheckout({
    appointment: selectedAppointment,
    orderLinks,
    canCharge,
    onOpenSale: openSale,
    onSettled: settled.settle,
    nowMs: nowMs ?? 0,
  })

  return (
    <div className="flex flex-col gap-4 max-md:flex-1">
      <OfflineAgendaSaver agenda={offlineAgenda} />
      <PageHeader
        title="Agenda"
        primaryAction={{
          label: 'Novo agendamento',
          icon: Plus,
          onSelect: openCreateDialog,
          disabled: !canCreate,
          disabledReason: 'Cadastre uma unidade com profissional e serviço primeiro.',
        }}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant={showCancelled ? 'secondary' : 'outline'}
              aria-pressed={showCancelled}
              onClick={() => navigate({ showCancelled: !showCancelled })}
              title="Exibir também os agendamentos cancelados na grade"
            >
              {showCancelled ? 'Ocultar cancelados' : 'Mostrar cancelados'}
            </Button>
            <Button
              variant="outline"
              onClick={() => navigate({ date: shiftDateInOrgTz(date, -1, timezone) })}
            >
              ←
            </Button>
            <Button variant="ghost" onClick={goToNow} disabled={atNow}>
              Hoje
            </Button>
            <Button
              variant="outline"
              onClick={() => navigate({ date: shiftDateInOrgTz(date, 1, timezone) })}
            >
              →
            </Button>
            <DatePickerButton
              value={isoToLocalDate(date)}
              onValueChange={(day) => navigate({ date: localDateToIso(day) })}
              label="Ir para data"
              today={() => isoToLocalDate(today)}
            />
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <p className="text-muted-foreground text-ui capitalize">{formatDateLabel(date)}</p>
        <ToChargeChip
          count={toChargeIds.size}
          active={highlightToCharge}
          onToggle={() => setHighlightToCharge((v) => !v)}
        />
      </div>

      {activeUnitId && !hasBusinessHours ? (
        <div className="border-warning/40 bg-warning-muted text-warning-muted-foreground text-ui flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2">
          <span>
            Esta unidade ainda não tem horários de funcionamento. O grid mostra o dia inteiro como
            disponível.
          </span>
          {canManage ? (
            <Link
              href={toRoute(settingsUrl('units'))}
              className="font-medium underline underline-offset-2 hover:opacity-80"
            >
              Configurar horários
            </Link>
          ) : null}
        </div>
      ) : null}

      {(() => {
        if (memberOperationMissing) {
          return (
            <EmptyState
              icon={<CalendarDays />}
              title="Seu perfil de agenda ainda não está pronto"
              description="Estamos finalizando a configuração do seu acesso à agenda. Isso costuma levar alguns instantes após o convite ser aceito. Se persistir, fale com a recepção para concluir seu cadastro."
              actionSlot={
                <Button variant="outline" size="sm" onClick={() => router.refresh()}>
                  Atualizar
                </Button>
              }
            />
          )
        }
        if (units.length === 0) {
          return (
            <EmptyState
              icon={<CalendarDays />}
              title="Comece cadastrando uma unidade"
              description="A agenda precisa de uma unidade com horários de funcionamento para exibir os encaixes."
              actionSlot={<NewUnitButton />}
            />
          )
        }
        if (memberOperations.length === 0) {
          return canManage ? (
            <EmptyState
              icon={<CalendarDays />}
              title="Nenhum profissional nesta unidade"
              description="Vincule ao menos um profissional a esta unidade para abrir a agenda."
              actionSlot={<Link href={toRoute(settingsUrl('team'))}>Convidar profissional</Link>}
            />
          ) : (
            <EmptyState
              icon={<CalendarDays />}
              title="Você ainda não atende nesta unidade"
              description="Seu perfil não está vinculado a esta unidade. Troque de unidade acima ou fale com a recepção para ser incluído aqui."
            />
          )
        }
        return (
          <AgendaGrid
            memberOperations={memberOperations}
            appointments={moving.appointments}
            customersById={customersById}
            servicesById={servicesById}
            date={date}
            timezone={timezone}
            slotMinutes={slotMinutes}
            dayHours={dayHours}
            hasBusinessHours={hasBusinessHours}
            blockSegments={blockSegments}
            onSelectAppointment={canCreate ? openEditDialog : undefined}
            onSelectSlot={
              canCreate && (date >= today || appointmentGrid?.allowPast)
                ? openSlotDialog
                : undefined
            }
            allowPast={appointmentGrid?.allowPast ?? false}
            onBlockRange={
              canCreate && (date >= today || appointmentGrid?.allowPast) ? blockRange : undefined
            }
            onSelectBlock={canCreate ? setSelectedBlock : undefined}
            onMoveAppointment={
              canCreate && (date >= today || appointmentGrid?.allowPast) ? moving.move : undefined
            }
            selectedSlot={dialogOpen && selectedSlot?.startTime ? selectedSlot : null}
            selectedDurationMinutes={slotDuration}
            scrollToNowKey={scrollToNowKey}
            onNowAlignedChange={setNowAligned}
            toChargeIds={toChargeIds}
            highlightToCharge={highlightToCharge}
          />
        )
      })()}

      {canCreate && activeUnitId ? (
        <AppointmentDialog
          open={dialogOpen}
          onOpenChange={handleDialogChange}
          unitId={activeUnitId}
          memberOperations={memberOperations}
          busyByMemberOperation={busyByMemberOperation}
          services={services}
          customers={customers}
          customerPlans={customerPlans}
          date={date}
          timezone={timezone}
          appointmentGrid={appointmentGrid}
          appointment={selectedAppointment}
          defaultMemberOperationId={selectedSlot?.memberOperationId}
          defaultStartTime={selectedSlot?.startTime || undefined}
          defaultEndTime={selectedSlot?.endTime}
          replacesBlockId={convertingBlockId}
          blockSegments={blockSegments}
          onDurationChange={setSlotDuration}
          businessName={businessName}
          confirmationTemplate={confirmationTemplate}
          selfMemberOperationId={selfMemberOperationId}
          canRegisterCustomer={canManageCustomers}
          checkout={checkout}
        />
      ) : null}
      <AgendaBlockActions
        block={selectedBlock}
        professionalName={
          memberOperations.find((p) => p.id === selectedBlock?.memberOperationId)?.name ?? ''
        }
        onClose={() => setSelectedBlock(null)}
        onConvert={convertBlock}
      />
      <AlertDialog
        open={moving.pending !== null}
        onOpenChange={(open) => {
          if (!open) moving.cancel()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mover agendamento?</AlertDialogTitle>
            <AlertDialogDescription>
              De {moving.pending?.fromLabel} para {moving.pending?.toLabel}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={moving.confirm}>Mover</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
