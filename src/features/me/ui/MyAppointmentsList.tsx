'use client'

import {
  APPOINTMENT_STATUS_LABEL,
  APPOINTMENT_STATUS_TONE,
  AppointmentActions,
  type AppointmentRowData,
} from '@/features/me/ui/AppointmentActions'
import { Badge, List, Typography, type ListEmptyContent } from '@cbrl/design'

export function MyAppointmentsList({
  label,
  heading,
  rows,
  empty,
}: {
  label: string
  heading: string
  rows: readonly AppointmentRowData[]
  empty?: ListEmptyContent
}) {
  return (
    <List
      aria-label={label}
      items={rows}
      getKey={(row) => row.appointmentId}
      empty={empty}
      header={
        <Typography variant="large" as="h2">
          {heading}
        </Typography>
      }
      renderItem={(row) => ({
        title: row.serviceName,
        badge: (
          <Badge variant={APPOINTMENT_STATUS_TONE[row.status]}>
            {APPOINTMENT_STATUS_LABEL[row.status]}
          </Badge>
        ),
        description: `${row.unitName} · ${row.memberOperationName} · ${row.startAtLabel} → ${row.endAtLabel}`,
        trailing: row.priceLabel,
        actions: row.status === 'scheduled' ? <AppointmentActions data={row} /> : undefined,
      })}
    />
  )
}
