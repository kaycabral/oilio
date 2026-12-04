import { describe, expect, it, vi } from 'vitest'
import { enforceSlotGrid } from './enforce-slot-grid'

vi.mock('server-only', () => ({}))
vi.mock('@/shared/lib/track', () => ({ track: vi.fn() }))

const open = { open: '09:00', close: '18:00' }
const unit = {
  id: 'u1',
  timezone: 'America/Sao_Paulo',
  agenda: {
    mode: 'appointment' as const,
    businessHours: {
      monday: open,
      tuesday: open,
      wednesday: open,
      thursday: open,
      friday: open,
      saturday: open,
      sunday: open,
    },
    slotMinutes: 30 as const,
    cancellationPolicy: { enabled: false, minNoticeMinutes: 120 },
    confirmationTemplates: { confirmation: '', reminder: '', cancellation: '' },
  },
}
const args = {
  unit,
  startAt: '2026-12-01T13:00:00.000Z',
  durationMinutes: 30,
  surface: 'reception' as const,
  orgId: 'o',
  userId: 'u',
  nowMs: Date.parse('2026-12-04T15:00:00.000Z'),
}

describe('enforceSlotGrid', () => {
  it('rejects a past start by default', () => {
    expect(enforceSlotGrid(args).ok).toBe(false)
  })

  it('accepts a past start on the grid when retroactive bookings are allowed', () => {
    expect(enforceSlotGrid({ ...args, allowPast: true }).ok).toBe(true)
  })

  it('still rejects an off-grid past start', () => {
    expect(
      enforceSlotGrid({ ...args, startAt: '2026-12-01T13:10:00.000Z', allowPast: true }).ok,
    ).toBe(false)
  })
})
