'use server'

import { loadAgendaPage } from './load-agenda'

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
    canCharge: p.canCharge,
  }
}

export type AppointmentFormData = Awaited<ReturnType<typeof loadAppointmentFormAction>>
