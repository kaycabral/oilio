'use client'

import type { AppointmentFormData } from '@/features/agenda/adapters/appointment-form.action'
import { AppointmentDialog } from '@/features/agenda/ui/AppointmentDialog'
import type { AppointmentCheckout } from '@/features/agenda/ui/AppointmentStatusActions'
import { useRouter } from 'next/navigation'

export function ShellAppointmentDialog({
  data,
  onOpenChange,
}: {
  data: AppointmentFormData
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const checkout: AppointmentCheckout = {
    state: 'scheduled',
    orderId: null,
    canCharge: data.canCharge,
    onOpenSale: (orderId) => router.push(`/orders/${orderId}`),
    onSettled: () => undefined,
  }
  const active = data.units.find((u) => u.id === data.activeUnitId)
  const appointmentGrid =
    active?.agenda.mode === 'appointment'
      ? {
          slotMinutes: active.agenda.slotMinutes,
          businessHours: active.agenda.businessHours,
          allowPast: active.agenda.allowRetroactiveAppointments === true,
        }
      : null
  if (!data.activeUnitId) return null
  return (
    <AppointmentDialog
      open
      onOpenChange={onOpenChange}
      unitId={data.activeUnitId}
      memberOperations={data.memberOperations}
      busyByMemberOperation={data.busyByMemberOperation}
      services={data.services}
      customers={data.customers}
      customerPlans={data.customerPlans}
      date={data.date}
      timezone={data.timezone}
      appointmentGrid={appointmentGrid}
      appointment={null}
      blockSegments={data.blockSegments}
      businessName={data.businessName}
      confirmationTemplate={data.confirmationTemplate}
      selfMemberOperationId={data.selfMemberOperationId}
      canRegisterCustomer={data.canManageCustomers}
      checkout={checkout}
    />
  )
}
