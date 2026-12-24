import type { FiscalDocumentStatus } from '@/domain'
import { getTodayInOrgTz, toOrgTime } from '@/domain/utils/timezone'

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

/** @remarks Hour of the sale in the unit's time zone; a sale from another day also shows the day. */
export function saleTimeLabel(closedAt: string, timeZone: string, now: Date = new Date()): string {
  const time = toOrgTime(closedAt, timeZone)
  const clock = `${pad(time.hour)}:${pad(time.minute)}`
  if (time.dateISO === getTodayInOrgTz(timeZone, now)) return clock
  const [, month, day] = time.dateISO.split('-')
  return `${day}/${month} ${clock}`
}

const INVOICE_LABEL: Record<FiscalDocumentStatus, string> = {
  pending: 'Nota aguardando SEFAZ',
  contingency: 'Nota em contingência',
  authorized: 'Nota autorizada',
  rejected: 'Nota rejeitada',
  denied: 'Nota denegada',
  cancelled: 'Nota cancelada',
}

export function invoiceLabel(status: FiscalDocumentStatus | null): string {
  return status === null ? 'Sem nota' : INVOICE_LABEL[status]
}
