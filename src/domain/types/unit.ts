import { z } from 'zod'

import type { WhatsappTemplates } from '../utils/whatsapp'
import { isValidSlug, slugify } from './slug'
import { INFORMAL_UNIT_FISCAL, UnitFiscal } from './tax'

export const UNIT_HOURS_MODES = ['fixed', 'always_open', 'appointment'] as const
export const UnitHoursMode = z.literal(UNIT_HOURS_MODES)
export type UnitHoursMode = z.infer<typeof UnitHoursMode>

export const HoursRange = z.object({
  open: z.string(),
  close: z.string(),
})
export type HoursRange = z.infer<typeof HoursRange>

export const DayHours = z.union([HoursRange, z.array(HoursRange), z.null()])
export type DayHours = z.infer<typeof DayHours>

export const BusinessHours = z.object({
  monday: DayHours,
  tuesday: DayHours,
  wednesday: DayHours,
  thursday: DayHours,
  friday: DayHours,
  saturday: DayHours,
  sunday: DayHours,
})
export type BusinessHours = z.infer<typeof BusinessHours>

export const EMPTY_BUSINESS_HOURS: BusinessHours = {
  monday: null,
  tuesday: null,
  wednesday: null,
  thursday: null,
  friday: null,
  saturday: null,
  sunday: null,
}

export function dayHoursToRanges(value: DayHours): HoursRange[] {
  if (value === null || value === undefined) return []
  return 'open' in value ? [value] : [...value]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export const SlotMinutes = z.literal([5, 10, 15, 30])
export type SlotMinutes = z.infer<typeof SlotMinutes>

export const SLOT_MINUTES_OPTIONS = [5, 10, 15, 30] as const satisfies readonly SlotMinutes[]

export function isValidSlotMinutes(v: unknown): v is SlotMinutes {
  return SLOT_MINUTES_OPTIONS.some((o) => o === v)
}

export const DEFAULT_SLOT_MINUTES: SlotMinutes = 15

export const CancellationPolicy = z.object({
  enabled: z.boolean(),
  minNoticeMinutes: z.number(),
})
export type CancellationPolicy = z.infer<typeof CancellationPolicy>

export const DEFAULT_CANCELLATION_POLICY: CancellationPolicy = {
  enabled: false,
  minNoticeMinutes: 120,
}

export const MIN_CANCELLATION_NOTICE_MINUTES = 0
export const MAX_CANCELLATION_NOTICE_MINUTES = 7 * 24 * 60

export function isValidCancellationNoticeMinutes(v: unknown): v is number {
  return (
    typeof v === 'number' &&
    Number.isFinite(v) &&
    Number.isInteger(v) &&
    v >= MIN_CANCELLATION_NOTICE_MINUTES &&
    v <= MAX_CANCELLATION_NOTICE_MINUTES
  )
}

export function normalizeCancellationPolicy(raw: unknown): CancellationPolicy {
  if (!isRecord(raw)) return { ...DEFAULT_CANCELLATION_POLICY }
  const r = raw
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : DEFAULT_CANCELLATION_POLICY.enabled,
    minNoticeMinutes: isValidCancellationNoticeMinutes(r.minNoticeMinutes)
      ? r.minNoticeMinutes
      : DEFAULT_CANCELLATION_POLICY.minNoticeMinutes,
  }
}

const ConfirmationTemplatesSchema = z.object({
  confirmation: z.string(),
  reminder: z.string(),
  cancellation: z.string(),
})
export const ConfirmationTemplates = ConfirmationTemplatesSchema
export type ConfirmationTemplates = z.infer<typeof ConfirmationTemplatesSchema>
type _ProofConfirmationTemplates = [
  z.infer<typeof ConfirmationTemplatesSchema> extends WhatsappTemplates ? true : false,
  WhatsappTemplates extends z.infer<typeof ConfirmationTemplatesSchema> ? true : false,
]
const _proofConfirmationTemplates: _ProofConfirmationTemplates = [true, true]
void _proofConfirmationTemplates

export const UnitAgendaFixed = z.object({
  mode: z.literal('fixed'),
  businessHours: BusinessHours,
})
export type UnitAgendaFixed = z.infer<typeof UnitAgendaFixed>

export const UnitAgendaAlwaysOpen = z.object({
  mode: z.literal('always_open'),
})
export type UnitAgendaAlwaysOpen = z.infer<typeof UnitAgendaAlwaysOpen>

export const UnitAgendaAppointment = z.object({
  mode: z.literal('appointment'),
  businessHours: BusinessHours,
  slotMinutes: SlotMinutes,
  cancellationPolicy: CancellationPolicy,
  confirmationTemplates: ConfirmationTemplates,
  allowRetroactiveAppointments: z.boolean().optional(),
})
export type UnitAgendaAppointment = z.infer<typeof UnitAgendaAppointment>

export const UnitAgendaConfig = z.union([
  UnitAgendaFixed,
  UnitAgendaAlwaysOpen,
  UnitAgendaAppointment,
])
export type UnitAgendaConfig = z.infer<typeof UnitAgendaConfig>

export const EMPTY_AGENDA_CONFIG: UnitAgendaConfig = {
  mode: 'fixed',
  businessHours: EMPTY_BUSINESS_HOURS,
}

export function unitUsesAgenda(unit: { agenda: UnitAgendaConfig }): boolean {
  return unit.agenda.mode === 'appointment'
}

/** @remarks Customer plans and subscriptions only exist for businesses that schedule appointments (#555). */
export function orgOffersPlans(units: readonly { agenda: UnitAgendaConfig }[]): boolean {
  return units.some(unitUsesAgenda)
}

export function isUnitBookable(unit: { agenda: UnitAgendaConfig }): boolean {
  return unitUsesAgenda(unit)
}

export function unitBusinessHours(agenda: UnitAgendaConfig): BusinessHours | null {
  return agenda.mode === 'always_open' ? null : agenda.businessHours
}

export function appointmentAgenda(agenda: UnitAgendaConfig): UnitAgendaAppointment | null {
  return agenda.mode === 'appointment' ? agenda : null
}

export function unitAllowsRetroactiveAppointments(agenda: UnitAgendaConfig): boolean {
  return agenda.mode === 'appointment' && agenda.allowRetroactiveAppointments === true
}

export function unitSlotMinutes(agenda: UnitAgendaConfig): SlotMinutes {
  return agenda.mode === 'appointment' ? agenda.slotMinutes : DEFAULT_SLOT_MINUTES
}

export function unitCancellationPolicySnapshot(agenda: UnitAgendaConfig): CancellationPolicy {
  const appointment = appointmentAgenda(agenda)
  return normalizeCancellationPolicy(appointment?.cancellationPolicy ?? DEFAULT_CANCELLATION_POLICY)
}

export const Address = z.object({
  postalCode: z.string(),
  state: z.string(),
  city: z.string(),
  neighborhood: z.string(),
  street: z.string(),
  number: z.string().nullable(),
  complement: z.string().nullable(),
  cityIbgeCode: z.string().nullable().optional(),
})
export type Address = z.infer<typeof Address>

export function isAddressComplete(address: Address): boolean {
  return (
    address.postalCode.trim().length > 0 &&
    address.state.trim().length > 0 &&
    address.city.trim().length > 0 &&
    address.neighborhood.trim().length > 0 &&
    address.street.trim().length > 0
  )
}

export const CompleteAddress = Address.refine(isAddressComplete, {
  message: 'address must be complete (postalCode, state, city, neighborhood, street)',
})
export type CompleteAddress = z.infer<typeof CompleteAddress>

export const EMPTY_ADDRESS: Address = {
  postalCode: '',
  state: '',
  city: '',
  neighborhood: '',
  street: '',
  number: null,
  complement: null,
}

export const DEFAULT_UNIT_TIMEZONE = 'America/Sao_Paulo'

export const Unit = z.object({
  id: z.string(),
  orgId: z.string(),
  name: z.string(),
  slug: z.string(),
  mobile: z.string(),
  email: z.string().nullable(),
  address: Address,
  timezone: z.string(),
  agenda: UnitAgendaConfig,
  archivedAt: z.string().nullable(),
  fiscal: UnitFiscal,
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type Unit = z.infer<typeof Unit>

export const StoredUnit = Unit.omit({ mobile: true, email: true })
export type StoredUnit = z.infer<typeof StoredUnit>

export const UnitPii = Unit.pick({ mobile: true, email: true })
export type UnitPii = z.infer<typeof UnitPii>

export const DEFAULT_UNIT_FISCAL: UnitFiscal = INFORMAL_UNIT_FISCAL

export const RESERVED_UNIT_SLUGS = new Set<string>([
  'admin',
  'api',
  'availability',
  'book',
  'booking',
  'me',
  'new',
  'settings',
  'signup',
  'support',
  'units',
])

export function isReservedUnitSlug(value: string): boolean {
  return RESERVED_UNIT_SLUGS.has(value)
}

export function slugifyUnitName(name: string): string {
  return slugify(name)
}

export function isValidUnitSlug(value: string): boolean {
  return isValidSlug(value) && !RESERVED_UNIT_SLUGS.has(value)
}
