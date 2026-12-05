import { describe, expect, it } from 'vitest'
import { agendaRules } from './agenda-rules'

const rules = agendaRules({
  appointments: [
    { id: 'a1', memberOperationId: 'ana', status: 'scheduled', startMin: 600, endMin: 630 },
    { id: 'b1', memberOperationId: 'bia', status: 'scheduled', startMin: 660, endMin: 690 },
    { id: 'b2', memberOperationId: 'bia', status: 'cancelled', startMin: 600, endMin: 630 },
  ],
  memberOperations: [
    { id: 'ana', catalogServiceIds: ['corte', 'barba'] },
    { id: 'bia', catalogServiceIds: ['corte'] },
  ],
  blockSegments: [
    { blockId: 'x', memberOperationId: 'bia', reason: 'Folga', startMin: 840, endMin: 900 },
    { blockId: 'y', memberOperationId: null, reason: 'Almoço', startMin: 720, endMin: 780 },
  ],
  nowMin: null,
  slotMinutes: 15,
  dayHours: [{ open: '09:00', close: '18:00' }],
  hasBusinessHours: true,
  window: { startMin: 360, endMin: 1320 },
})

describe('agendaRules', () => {
  it('knows which professional performs a service', () => {
    expect(rules.serves('ana', 'barba')).toBe(true)
    expect(rules.serves('bia', 'barba')).toBe(false)
    expect(rules.serves('bia', 'corte')).toBe(true)
    expect(rules.serves('nobody', 'corte')).toBe(false)
  })

  it('books against the blocks of each professional and of the whole unit', () => {
    expect(rules.bookableAt('ana', 840)).toBe(true)
    expect(rules.bookableAt('bia', 840)).toBe(false)
    expect(rules.bookableAt('ana', 720)).toBe(false)
  })

  it('drops into another column against that column appointments only', () => {
    const a1 = { id: 'a1', durationMinutes: 30 }
    expect(rules.canDropAt(a1, 'bia', 600)).toBe(true)
    expect(rules.canDropAt(a1, 'bia', 660)).toBe(false)
    expect(rules.canDropAt(a1, 'ana', 660)).toBe(true)
    expect(rules.canDropAt(a1, 'ana', 600)).toBe(true)
    expect(rules.canDropAt(a1, 'bia', 840)).toBe(false)
  })

  it('keeps past slots closed unless the unit allows retroactive bookings', () => {
    const base = {
      appointments: [],
      memberOperations: [{ id: 'ana', catalogServiceIds: ['corte'] }],
      blockSegments: [],
      nowMin: 900,
      slotMinutes: 15,
      dayHours: [{ open: '09:00', close: '18:00' }],
      hasBusinessHours: true,
      window: { startMin: 360, endMin: 1320 },
    }
    expect(agendaRules(base).bookableAt('ana', 600)).toBe(false)
    expect(agendaRules({ ...base, allowPast: true }).bookableAt('ana', 600)).toBe(true)
    const moved = { id: 'm', durationMinutes: 30 }
    expect(agendaRules(base).canDropAt(moved, 'ana', 600)).toBe(false)
    expect(agendaRules({ ...base, allowPast: true }).canDropAt(moved, 'ana', 600)).toBe(true)
  })
})
