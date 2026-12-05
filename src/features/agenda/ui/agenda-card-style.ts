import { type Appointment } from '@/domain'

const STATUS_STYLES: Record<Appointment['status'], string> = {
  scheduled: 'bg-info-muted border-info/40 border-l-4 border-l-info text-info-muted-foreground',
  in_service:
    'bg-warning-muted border-warning/40 border-l-4 border-l-warning text-warning-muted-foreground',
  completed:
    'bg-success-muted border-success/40 border-l-4 border-l-success text-success-muted-foreground',
  cancelled: 'bg-muted border-muted-foreground/30 text-muted-foreground line-through opacity-60',
  no_show:
    'bg-destructive/10 border-destructive/40 border-l-4 border-l-destructive text-destructive',
}

const TO_CHARGE_STYLE = 'border-dashed border-l-warning'
const HIGHLIGHT_STYLE = 'ring-2 ring-warning ring-offset-1'

export function cardStyle(
  appointment: Appointment,
  toChargeIds: ReadonlySet<string> | undefined,
  highlight: boolean,
): string {
  const base = STATUS_STYLES[appointment.status]
  if (!toChargeIds?.has(appointment.id)) return base
  return [base, TO_CHARGE_STYLE, highlight ? HIGHLIGHT_STYLE : ''].join(' ').trim()
}
