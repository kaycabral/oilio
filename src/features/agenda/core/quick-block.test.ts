import { describe, expect, it } from 'vitest'
import { blockLabel, parseQuickBlockForm } from './quick-block'

function form(fields: Record<string, string>): FormData {
  const fd = new FormData()
  for (const [k, v] of Object.entries(fields)) fd.set(k, v)
  return fd
}

const BASE = {
  unitId: 'u1',
  memberOperationId: 'p1',
  date: '2026-12-04',
  startTime: '10:00',
  endTime: '11:30',
}

describe('parseQuickBlockForm', () => {
  it('accepts a block without a reason', () => {
    expect(parseQuickBlockForm(form(BASE))).toEqual({
      unitId: 'u1',
      memberOperationId: 'p1',
      date: '2026-12-04',
      start: '10:00',
      end: '11:30',
      reason: '',
    })
  })

  it('keeps a trimmed reason', () => {
    const parsed = parseQuickBlockForm(form({ ...BASE, reason: '  Encaixe  ' }))
    expect(typeof parsed !== 'string' && parsed.reason).toBe('Encaixe')
  })

  it.each([
    [{ memberOperationId: '' }, 'Profissional é obrigatório'],
    [{ date: '04/12' }, 'Data inválida'],
    [{ endTime: '10:00' }, 'O término precisa ser depois do início'],
    [{ startTime: '10' }, 'Horário inválido'],
    [{ reason: 'x'.repeat(81) }, 'Motivo com no máximo 80 caracteres'],
  ])('rejects %o', (override, message) => {
    expect(parseQuickBlockForm(form({ ...BASE, ...override }))).toBe(message)
  })
})

describe('blockLabel', () => {
  it('falls back to "Bloqueado" without a reason', () => {
    expect(blockLabel('')).toBe('Bloqueado')
    expect(blockLabel('Almoço')).toBe('Almoço')
  })
})
