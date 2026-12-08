'use server'

import { loadAgendaPage } from './load-agenda'

/** Today's agenda data, for the new-appointment dialog opened outside the agenda page. */
export async function loadAppointmentFormAction() {
  const p = await loadAgendaPage({})
  return {
    date: p.date,
    timezone: p.timezone,
    units: p.units,
    activeUnitId: p.activeUnitId,
    memberOperations: p.memberOperations,
    busyByMemberOperation: p.busyByMemberOperation,
    services: p.services,
    customers: p.customers,
    customerPlans: p.customerPlans,
    blockSegments: p.blockSegments,
    businessName: p.businessName,
    confirmationTemplate: p.confirmationTemplate,
    selfMemberOperationId: p.selfMemberOperationId,
    canManageCustomers: p.canManageCustomers,
  }
}

export type AppointmentFormData = Awaited<ReturnType<typeof loadAppointmentFormAction>>
