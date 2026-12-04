import { hhmmToMinutes } from '@/domain'
import { formString } from '@/shared/form-data'

export type ParsedQuickBlock = {
  unitId: string
  memberOperationId: string
  date: string
  start: string
  end: string
  reason: string
}

const HHMM = /^\d{2}:\d{2}$/
export const QUICK_BLOCK_REASON_MAX = 80

/** @remarks A one-off block of one professional's time, made from the agenda; the reason is optional. */
export function parseQuickBlockForm(formData: FormData): ParsedQuickBlock | string {
  const unitId = formString(formData, 'unitId').trim()
  if (!unitId) return 'Unidade é obrigatória'
  const memberOperationId = formString(formData, 'memberOperationId').trim()
  if (!memberOperationId) return 'Profissional é obrigatório'
  const date = formString(formData, 'date')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Data inválida'
  const start = formString(formData, 'startTime')
  const end = formString(formData, 'endTime')
  if (!HHMM.test(start) || !HHMM.test(end)) return 'Horário inválido'
  if (hhmmToMinutes(end) <= hhmmToMinutes(start)) return 'O término precisa ser depois do início'
  const reason = formString(formData, 'reason').trim()
  if (reason.length > QUICK_BLOCK_REASON_MAX) {
    return `Motivo com no máximo ${QUICK_BLOCK_REASON_MAX} caracteres`
  }
  return { unitId, memberOperationId, date, start, end, reason }
}

/** @remarks How a block reads on the agenda: its reason, or "Bloqueado" when none was given. */
export function blockLabel(reason: string): string {
  return reason.trim() || 'Bloqueado'
}
