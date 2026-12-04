import {
  type BusinessHours,
  DEFAULT_CANCELLATION_POLICY,
  DEFAULT_SLOT_MINUTES,
  DEFAULT_WHATSAPP_TEMPLATES,
  type UnitAgendaAppointment,
} from '@/domain'
import { describe, expect, it } from 'vitest'
import {
  assembleAgenda,
  parseAddress,
  parseAppointmentConfig,
  parseBusinessHours,
  parseHoursMode,
  parseUnitForm,
} from './unit-form'

function fd(entries: Record<string, string>): FormData {
  const form = new FormData()
  for (const [k, v] of Object.entries(entries)) form.append(k, v)
  return form
}

const VALID_ADDRESS: Record<string, string> = {
  postalCode: '01310-100',
  state: 'SP',
  city: 'São Paulo',
  neighborhood: 'Bela Vista',
  street: 'Av. Paulista',
  number: '1000',
}

describe('parseAddress', () => {
  it('parses a complete address, stripping CEP punctuation and defaulting complement to null', () => {
    expect(parseAddress(fd(VALID_ADDRESS))).toEqual({
      postalCode: '01310100',
      state: 'SP',
      city: 'São Paulo',
      neighborhood: 'Bela Vista',
      street: 'Av. Paulista',
      number: '1000',
      complement: null,
    })
  })

  it('rejects an invalid CEP', () => {
    expect(typeof parseAddress(fd({ ...VALID_ADDRESS, postalCode: '123' }))).toBe('string')
  })

  it('rejects an incomplete address', () => {
    const { city: _city, ...rest } = VALID_ADDRESS
    expect(typeof parseAddress(fd(rest))).toBe('string')
  })

  it('rejects a missing number', () => {
    const { number: _number, ...rest } = VALID_ADDRESS
    expect(typeof parseAddress(fd(rest))).toBe('string')
  })
})

describe('parseHoursMode', () => {
  it('returns null when absent — creation requires an explicit choice (#1401)', () => {
    expect(parseHoursMode(new FormData())).toBeNull()
  })

  it('reads a known mode', () => {
    expect(parseHoursMode(fd({ hoursMode: 'always_open' }))).toBe('always_open')
  })

  it('returns null for an unknown value instead of silently defaulting', () => {
    expect(parseHoursMode(fd({ hoursMode: 'bogus' }))).toBeNull()
  })
})

describe('parseBusinessHours', () => {
  it('returns null when no day is enabled', () => {
    expect(parseBusinessHours(new FormData(), 'fixed')).toBeNull()
  })

  it('parses a fixed-mode day with a single range', () => {
    const result = parseBusinessHours(
      fd({ bh_monday_enabled: 'on', bh_monday_0_open: '09:00', bh_monday_0_close: '18:00' }),
      'fixed',
    )
    expect(result).toMatchObject({ monday: [{ open: '09:00', close: '18:00' }], tuesday: null })
  })

  it('fills every day in always_open mode regardless of day switches (grid hidden)', () => {
    const result = parseBusinessHours(new FormData(), 'always_open')
    expect(result).toMatchObject({
      monday: [{ open: '00:00', close: '23:59' }],
      sunday: [{ open: '00:00', close: '23:59' }],
    })
  })

  it('errors when an enabled fixed day has no range', () => {
    expect(typeof parseBusinessHours(fd({ bh_monday_enabled: 'on' }), 'fixed')).toBe('string')
  })

  it('errors on an invalid range', () => {
    const result = parseBusinessHours(
      fd({ bh_monday_enabled: 'on', bh_monday_0_open: '18:00', bh_monday_0_close: '09:00' }),
      'fixed',
    )
    expect(typeof result).toBe('string')
  })
})

const VALID_UNIT: Record<string, string> = {
  ...VALID_ADDRESS,
  name: 'Matriz',
  mobile: '11999998888',
  hoursMode: 'fixed',
  bh_monday_enabled: 'on',
  bh_monday_0_open: '09:00',
  bh_monday_0_close: '18:00',
}

describe('parseUnitForm', () => {
  it('parses a valid unit with derived defaults', () => {
    const result = parseUnitForm(fd(VALID_UNIT))
    expect(result).toMatchObject({
      name: 'Matriz',
      slug: '',
      email: null,
      hoursMode: 'fixed',
    })
    expect(typeof result === 'object' ? result.mobile : '').toMatch(/\d/)
  })

  it('rejects a too-short name', () => {
    expect(typeof parseUnitForm(fd({ ...VALID_UNIT, name: 'A' }))).toBe('string')
  })

  it('rejects an explicit invalid slug', () => {
    expect(typeof parseUnitForm(fd({ ...VALID_UNIT, slug: 'A B' }))).toBe('string')
  })

  it('rejects a missing whatsapp', () => {
    const { mobile: _w, ...rest } = VALID_UNIT
    expect(typeof parseUnitForm(fd(rest))).toBe('string')
  })

  it('rejects a form without an explicit hours mode (#1401)', () => {
    const { hoursMode: _m, ...rest } = VALID_UNIT
    const result = parseUnitForm(fd(rest))
    expect(result).toBe('Escolha como a unidade atende')
  })

  it('rejects a landline at the boundary (strict BR mobile, 9th digit)', () => {
    const result = parseUnitForm(fd({ ...VALID_UNIT, mobile: '1133334444' }))
    expect(typeof result).toBe('string')
    expect(result).toMatch(/9 dígitos/)
  })

  it('propagates an address error', () => {
    expect(typeof parseUnitForm(fd({ ...VALID_UNIT, postalCode: '1' }))).toBe('string')
  })

  it('propagates a business-hours error', () => {
    expect(
      typeof parseUnitForm(
        fd({ ...VALID_UNIT, bh_monday_0_open: '20:00', bh_monday_0_close: '08:00' }),
      ),
    ).toBe('string')
  })

  it('rejects a unit with no operating day declared (hours REQUIRED in v2)', () => {
    const noDays = { ...VALID_ADDRESS, name: 'Matriz', mobile: '11999998888' }
    expect(typeof parseUnitForm(fd(noDays))).toBe('string')
  })
})

const HOURS: BusinessHours = {
  monday: { open: '09:00', close: '18:00' },
  tuesday: null,
  wednesday: null,
  thursday: null,
  friday: null,
  saturday: null,
  sunday: null,
}

const APPOINTMENT_INPUT = {
  slotMinutes: 15,
  cancellationPolicy: { enabled: false, minNoticeMinutes: 120 },
  confirmationTemplates: {
    confirmation: 'c',
    reminder: 'r',
    cancellation: 'x',
  },
} as const

describe('assembleAgenda', () => {
  it('builds the fixed variant (no agenda-only configs)', () => {
    expect(assembleAgenda('fixed', HOURS, null, null)).toEqual({
      mode: 'fixed',
      businessHours: HOURS,
    })
  })

  it('builds the always_open variant (no businessHours, no configs)', () => {
    expect(assembleAgenda('always_open', HOURS, null, null)).toEqual({ mode: 'always_open' })
  })

  it('falls back to appointment defaults when no config is supplied', () => {
    const agenda = assembleAgenda('appointment', HOURS, null, null)
    expect(agenda.mode).toBe('appointment')
    if (agenda.mode !== 'appointment') throw new Error('expected appointment')
    expect(agenda.businessHours).toEqual(HOURS)
    expect(agenda.slotMinutes).toBe(DEFAULT_SLOT_MINUTES)
    expect(agenda.cancellationPolicy).toEqual(DEFAULT_CANCELLATION_POLICY)
    expect(agenda.confirmationTemplates).toEqual(DEFAULT_WHATSAPP_TEMPLATES)
  })

  it('uses the inline form config for the appointment-only fields', () => {
    const agenda = assembleAgenda('appointment', HOURS, null, {
      slotMinutes: 30,
      cancellationPolicy: { enabled: true, minNoticeMinutes: 240 },
      confirmationTemplates: { confirmation: 'cc', reminder: 'rr', cancellation: 'xx' },
    })
    if (agenda.mode !== 'appointment') throw new Error('expected appointment')
    expect(agenda.slotMinutes).toBe(30)
    expect(agenda.cancellationPolicy).toEqual({ enabled: true, minNoticeMinutes: 240 })
    expect(agenda.confirmationTemplates).toEqual({
      confirmation: 'cc',
      reminder: 'rr',
      cancellation: 'xx',
    })
  })

  it('takes new form hours + configs over the prior appointment agenda', () => {
    const prior: UnitAgendaAppointment = {
      mode: 'appointment',
      businessHours: HOURS,
      slotMinutes: 30,
      cancellationPolicy: { enabled: true, minNoticeMinutes: 240 },
      confirmationTemplates: { confirmation: 'c', reminder: 'r', cancellation: 'x' },
    }
    const newHours: BusinessHours = { ...HOURS, tuesday: { open: '10:00', close: '16:00' } }
    const agenda = assembleAgenda('appointment', newHours, prior, APPOINTMENT_INPUT)
    if (agenda.mode !== 'appointment') throw new Error('expected appointment')
    expect(agenda.businessHours).toEqual(newHours)
    expect(agenda.slotMinutes).toBe(15)
  })

  it('drops the appointment configs when switching appointment → fixed', () => {
    const prior: UnitAgendaAppointment = {
      mode: 'appointment',
      businessHours: HOURS,
      slotMinutes: 30,
      cancellationPolicy: { enabled: true, minNoticeMinutes: 240 },
      confirmationTemplates: { confirmation: 'c', reminder: 'r', cancellation: 'x' },
    }
    expect(assembleAgenda('fixed', HOURS, prior, null)).toEqual({
      mode: 'fixed',
      businessHours: HOURS,
    })
  })
})

describe('parseAppointmentConfig', () => {
  it('reads the retroactive bookings switch, off when absent', () => {
    expect(parseAppointmentConfig(fd({})).allowRetroactiveAppointments).toBe(false)
    expect(
      parseAppointmentConfig(fd({ allowRetroactiveAppointments: 'on' }))
        .allowRetroactiveAppointments,
    ).toBe(true)
  })

  it('parses slot, cancellation policy (enabled) and templates from the form', () => {
    const config = parseAppointmentConfig(
      fd({
        slotMinutes: '30',
        cancellationEnabled: 'on',
        cancellationMinNotice: '240',
        templateConfirmation: 'Oi confirmação',
        templateReminder: 'Oi lembrete',
        templateCancellation: 'Oi cancelamento',
      }),
    )
    expect(config.slotMinutes).toBe(30)
    expect(config.cancellationPolicy).toEqual({ enabled: true, minNoticeMinutes: 240 })
    expect(config.confirmationTemplates).toEqual({
      confirmation: 'Oi confirmação',
      reminder: 'Oi lembrete',
      cancellation: 'Oi cancelamento',
    })
  })

  it('treats an absent cancellation switch as disabled and fills missing fields with defaults', () => {
    const config = parseAppointmentConfig(fd({}))
    expect(config.slotMinutes).toBe(DEFAULT_SLOT_MINUTES)
    expect(config.cancellationPolicy.enabled).toBe(false)
    expect(config.cancellationPolicy.minNoticeMinutes).toBe(
      DEFAULT_CANCELLATION_POLICY.minNoticeMinutes,
    )
    expect(config.confirmationTemplates).toEqual(DEFAULT_WHATSAPP_TEMPLATES)
  })

  it('falls back to the default slot for an invalid value', () => {
    expect(parseAppointmentConfig(fd({ slotMinutes: '7' })).slotMinutes).toBe(DEFAULT_SLOT_MINUTES)
  })
})
