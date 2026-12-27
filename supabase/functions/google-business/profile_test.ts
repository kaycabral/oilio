import { assertEquals } from '@std/assert'
import {
  type Agenda,
  bookingUri,
  buildLocationPatch,
  primaryPhone,
  regularHours,
  specialHours,
  toLocal,
} from './profile.ts'

const TZ = 'America/Sao_Paulo'
const NOW = new Date('2027-02-01T12:00:00Z')

const WEEKDAYS_9_TO_18: Agenda = {
  mode: 'fixed',
  businessHours: {
    monday: { open: '09:00', close: '18:00' },
    tuesday: [
      { open: '09:00', close: '12:00' },
      { open: '13:30', close: '18:00' },
    ],
    wednesday: null,
    thursday: { open: '09:00', close: '18:00' },
    friday: { open: '22:00', close: '02:00' },
    saturday: { open: '08:00', close: '24:00' },
    sunday: null,
  },
}

Deno.test('regular hours become one Google period per open range', () => {
  assertEquals(regularHours(WEEKDAYS_9_TO_18), [
    {
      openDay: 'MONDAY',
      openTime: { hours: 9, minutes: 0 },
      closeDay: 'MONDAY',
      closeTime: { hours: 18, minutes: 0 },
    },
    {
      openDay: 'TUESDAY',
      openTime: { hours: 9, minutes: 0 },
      closeDay: 'TUESDAY',
      closeTime: { hours: 12, minutes: 0 },
    },
    {
      openDay: 'TUESDAY',
      openTime: { hours: 13, minutes: 30 },
      closeDay: 'TUESDAY',
      closeTime: { hours: 18, minutes: 0 },
    },
    {
      openDay: 'THURSDAY',
      openTime: { hours: 9, minutes: 0 },
      closeDay: 'THURSDAY',
      closeTime: { hours: 18, minutes: 0 },
    },
    {
      openDay: 'FRIDAY',
      openTime: { hours: 22, minutes: 0 },
      closeDay: 'FRIDAY',
      closeTime: { hours: 24, minutes: 0 },
    },
    {
      openDay: 'SATURDAY',
      openTime: { hours: 8, minutes: 0 },
      closeDay: 'SATURDAY',
      closeTime: { hours: 24, minutes: 0 },
    },
  ])
})

Deno.test('an always-open unit is open all day every day', () => {
  const periods = regularHours({ mode: 'always_open' })
  assertEquals(periods.length, 7)
  assertEquals(periods[0], {
    openDay: 'SUNDAY',
    openTime: { hours: 0, minutes: 0 },
    closeDay: 'SUNDAY',
    closeTime: { hours: 24, minutes: 0 },
  })
})

Deno.test('malformed or empty ranges are skipped', () => {
  assertEquals(
    regularHours({
      mode: 'fixed',
      businessHours: {
        monday: [
          { open: '9h', close: '18:00' },
          { open: '10:00', close: '10:00' },
        ],
      },
    }),
    [],
  )
})

Deno.test('UTC instants are read on the unit clock', () => {
  assertEquals(toLocal('2027-02-02T02:30:00Z', TZ), { date: '2027-02-01', minutes: 23 * 60 + 30 })
  assertEquals(toLocal('nope', TZ), null)
})

Deno.test('a closure covering whole local days closes them', () => {
  assertEquals(
    specialHours(
      WEEKDAYS_9_TO_18,
      [{ startAt: '2027-02-08T03:00:00Z', endAt: '2027-02-10T03:00:00Z' }],
      TZ,
      NOW,
    ),
    [
      {
        startDate: { year: 2027, month: 2, day: 8 },
        endDate: { year: 2027, month: 2, day: 8 },
        closed: true,
      },
      {
        startDate: { year: 2027, month: 2, day: 9 },
        endDate: { year: 2027, month: 2, day: 9 },
        closed: true,
      },
    ],
  )
})

Deno.test('a partial closure keeps the hours left over that day', () => {
  assertEquals(
    specialHours(
      WEEKDAYS_9_TO_18,
      [{ startAt: '2027-02-08T15:00:00Z', endAt: '2027-02-08T17:00:00Z' }],
      TZ,
      NOW,
    ),
    [
      {
        startDate: { year: 2027, month: 2, day: 8 },
        openTime: { hours: 9, minutes: 0 },
        endDate: { year: 2027, month: 2, day: 8 },
        closeTime: { hours: 12, minutes: 0 },
      },
      {
        startDate: { year: 2027, month: 2, day: 8 },
        openTime: { hours: 14, minutes: 0 },
        endDate: { year: 2027, month: 2, day: 8 },
        closeTime: { hours: 18, minutes: 0 },
      },
    ],
  )
})

Deno.test('closures outside open hours, in the past or inverted change nothing', () => {
  assertEquals(
    specialHours(
      WEEKDAYS_9_TO_18,
      [
        { startAt: '2027-02-08T22:00:00Z', endAt: '2027-02-08T23:00:00Z' },
        { startAt: '2027-01-10T03:00:00Z', endAt: '2027-01-12T03:00:00Z' },
        { startAt: '2027-02-09T15:00:00Z', endAt: '2027-02-09T12:00:00Z' },
        { startAt: '2027-02-10T03:00:00Z', endAt: '2027-02-11T03:00:00Z' },
      ],
      TZ,
      NOW,
    ),
    [],
  )
})

Deno.test('the phone goes out in E.164 and only when valid', () => {
  assertEquals(primaryPhone('5511999990000'), '+5511999990000')
  assertEquals(primaryPhone(null), null)
  assertEquals(primaryPhone('999'), null)
})

Deno.test('the booking link points at the public unit page', () => {
  assertEquals(
    bookingUri('https://www.oilio.com.br/', 'ze', 'centro'),
    'https://www.oilio.com.br/ze/centro',
  )
})

Deno.test('the patch carries every field Oilio owns', () => {
  const patch = buildLocationPatch(
    {
      agenda: { mode: 'always_open' },
      timezone: TZ,
      closures: [],
      mobile: '5511999990000',
      websiteUri: 'https://ze.com.br',
      description: 'Barbearia',
    },
    NOW,
  )
  assertEquals(
    patch.updateMask,
    'regularHours,specialHours,websiteUri,profile.description,phoneNumbers.primaryPhone',
  )
  assertEquals(patch.body.phoneNumbers, { primaryPhone: '+5511999990000' })
  assertEquals(patch.body.websiteUri, 'https://ze.com.br')
  assertEquals(patch.body.profile, { description: 'Barbearia' })
  assertEquals(patch.body.specialHours, { specialHourPeriods: [] })
})

Deno.test('without a phone the patch clears the rest and leaves the phone alone', () => {
  const patch = buildLocationPatch(
    {
      agenda: { mode: 'fixed', businessHours: null },
      timezone: TZ,
      closures: [],
      mobile: null,
      websiteUri: null,
      description: null,
    },
    NOW,
  )
  assertEquals(patch.updateMask, 'regularHours,specialHours,websiteUri,profile.description')
  assertEquals(patch.body.phoneNumbers, undefined)
  assertEquals(patch.body.websiteUri, '')
  assertEquals(patch.body.regularHours, { periods: [] })
})
