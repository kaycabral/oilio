'use client'

import { type Appointment, type AppointmentStatus } from '@/domain'
import { useState } from 'react'

/** @remarks A server action answers before its refreshed agenda arrives, so for a moment the props still hold the old status and reopening the card would offer the step just taken. Keeps each confirmed status on top of the props until the server catches up. */
export function useSettledStatuses(appointments: Appointment[]) {
  const [settled, setSettled] = useState<Readonly<Record<string, AppointmentStatus>>>({})
  const [seen, setSeen] = useState(appointments)

  if (seen !== appointments) {
    setSeen(appointments)
    const pending = Object.entries(settled).filter(([id, status]) =>
      appointments.some((a) => a.id === id && a.status !== status),
    )
    if (pending.length !== Object.keys(settled).length) setSettled(Object.fromEntries(pending))
  }

  const shown = Object.keys(settled).length
    ? appointments.map((a) => {
        const status = settled[a.id]
        return status && status !== a.status ? { ...a, status } : a
      })
    : appointments

  function settle(appointmentId: string, status: AppointmentStatus) {
    setSettled((prev) => ({ ...prev, [appointmentId]: status }))
  }

  return { appointments: shown, settle }
}
