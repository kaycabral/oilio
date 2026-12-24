'use server'

import {
  attributionFromParams,
  getTodayInOrgTz,
  isBookingLimitsUnrestricted,
  isInstantWithinTimeScope,
  isReservedSlug,
  isReservedUnitSlug,
  isUnitPubliclyLive,
  isValidSlug,
  isValidUnitSlug,
  type BookingLimits,
  type PublicCatalogItem,
} from '@/domain'
import { checkBookingLimits } from '@/features/booking/adapters/check-booking-limits'
import { isSlotTaken, logDoubleBookBlocked } from '@/features/booking/adapters/commit-appointment'
import { enforceSlotGrid } from '@/features/booking/adapters/enforce-slot-grid'
import { resolveCustomerSubscriptionScope } from '@/features/booking/adapters/subscription-scope.repo'
import {
  listPublicUnitProfessionals,
  listPublicUnitServices,
  type PublicUnit,
} from '@/features/self-book/adapters/public-booking'
import { getPublicOrgSummary } from '@/features/self-book/adapters/public-org'
import { parseWizardFields, type WizardFields } from '@/features/self-book/core/wizard-fields'
import { getSessionUser } from '@/shared/auth/session'
import { sessionDb } from '@/shared/db/client'
import { newId } from '@/shared/db/new-id'
import { must } from '@/shared/db/query'
import { formString } from '@/shared/form-data'
import { getUserDoc } from '@/shared/org/membership'
import { channelOf, emitClientFunnelEvent } from '@/shared/product'
import type { PostgrestError } from '@supabase/supabase-js'

export type WizardBookingResult =
  | { ok: true; bookingId: string; orgId: string; unitSlug: string }
  | { ok: false; error: string }
  | {
      ok: false
      kind: 'reschedule-required'
      error: string
      existingAppointment: { id: string; startAt: string }
      rescheduleHref: string
    }
  | { ok: false; kind: 'out-of-scope'; error: string }
  | { ok: false; kind: 'needs-login' }
  | { ok: false; kind: 'needs-completion' }

async function resolveWizardEntities(
  orgId: string,
  units: readonly PublicUnit[],
  fields: Pick<WizardFields, 'serviceId' | 'memberOperationId'>,
  unitSlug: string,
): Promise<{ unit: PublicUnit; service: PublicCatalogItem } | string> {
  const unit = units.find((u) => u.slug === unitSlug)
  if (!unit) return 'Unidade não encontrada.'

  const [services, professionals] = await Promise.all([
    listPublicUnitServices(orgId, unit.id),
    listPublicUnitProfessionals(orgId, unit.id),
  ])
  const service = services.find((s) => s.id === fields.serviceId)
  if (!service) return 'Serviço indisponível.'

  const memberOperation = professionals.find((p) => p.id === fields.memberOperationId)
  if (!memberOperation) return 'Profissional indisponível.'
  if (!memberOperation.catalogServiceIds.includes(service.id)) {
    return 'Profissional não executa este serviço.'
  }

  return { unit, service }
}

async function findOwnCustomerId(orgId: string, userId: string): Promise<string | null> {
  const db = await sessionDb()
  const row = must(
    await db
      .from('customers')
      .select('id')
      .eq('org_id', orgId)
      .eq('user_id', userId)
      .limit(1)
      .maybeSingle(),
  )
  return row?.id ?? null
}

const PLAN_CATEGORY_OUT_OF_SCOPE =
  'Esse serviço está fora das categorias do seu plano. Fale com a unidade pra combinar essa exceção.'

const PLAN_TIME_OUT_OF_SCOPE =
  'Esse horário está fora da janela do seu plano. Fale com a unidade pra combinar essa exceção.'

async function checkWizardSubscriptionScope(args: {
  org: { id: string; timezone: string }
  session: Awaited<ReturnType<typeof getSessionUser>>
  service: PublicCatalogItem
  startAtDate: Date
}): Promise<{ bookingLimits: BookingLimits | null } | { error: WizardBookingResult }> {
  const { org, session, service, startAtDate } = args
  if (!session) return { bookingLimits: null }
  const scope = await resolveCustomerSubscriptionScope(org.id, session.uid)

  if (scope.includedCategoryIds) {
    const covered = service.categoryId !== null && scope.includedCategoryIds.has(service.categoryId)
    if (!covered) {
      return { error: { ok: false, kind: 'out-of-scope', error: PLAN_CATEGORY_OUT_OF_SCOPE } }
    }
  }
  if (scope.allowedTimeScope) {
    const todayInTz = getTodayInOrgTz(org.timezone)
    const inScope = isInstantWithinTimeScope(
      scope.allowedTimeScope,
      startAtDate.toISOString(),
      org.timezone,
      todayInTz,
    )
    if (!inScope) {
      return { error: { ok: false, kind: 'out-of-scope', error: PLAN_TIME_OUT_OF_SCOPE } }
    }
  }
  return { bookingLimits: scope.bookingLimits }
}

async function enforceWizardBookingLimits(args: {
  org: { id: string; timezone: string }
  customerId: string | null
  startAtDate: Date
  session: Awaited<ReturnType<typeof getSessionUser>>
  bookingLimits: BookingLimits | null
}): Promise<WizardBookingResult | null> {
  const { session, bookingLimits } = args
  if (!session || !bookingLimits || isBookingLimitsUnrestricted(bookingLimits)) return null
  if (args.customerId === null) return null
  const limitCheck = await checkBookingLimits({
    orgId: args.org.id,
    orgTimezone: args.org.timezone,
    customerId: args.customerId,
    limits: bookingLimits,
    proposedStartAt: args.startAtDate.toISOString(),
  })
  if (limitCheck.kind === 'reschedule-required') {
    return {
      ok: false,
      kind: 'reschedule-required',
      error: 'Você já tem um agendamento neste dia. Reagende-o em vez de criar um novo.',
      existingAppointment: limitCheck.existingAppointment,
      rescheduleHref: `/me/appointments`,
    }
  }
  if (limitCheck.kind === 'blocked') return { ok: false, error: limitCheck.message }
  return null
}

const SLOT_GONE = 'Esse horário não está mais disponível. Volte e escolha outro.'

const SELF_BOOKING_CLOSED =
  'A agenda online desta unidade está indisponível. Fale com a unidade pelo WhatsApp.'

function bookingFailure(error: PostgrestError, onSlotTaken: () => void): WizardBookingResult {
  if (error.message === 'self_booking_quota_reached') {
    return { ok: false, error: SELF_BOOKING_CLOSED }
  }
  if (error.message === 'slot_unavailable') return { ok: false, error: SLOT_GONE }
  if (error.message === 'plan_category_out_of_scope') {
    return { ok: false, kind: 'out-of-scope', error: PLAN_CATEGORY_OUT_OF_SCOPE }
  }
  if (error.message === 'plan_time_out_of_scope') {
    return { ok: false, kind: 'out-of-scope', error: PLAN_TIME_OUT_OF_SCOPE }
  }
  if (!isSlotTaken(error)) throw error
  onSlotTaken()
  return { ok: false, error: SLOT_GONE }
}

export async function createWizardBooking(formData: FormData): Promise<WizardBookingResult> {
  const slug = formString(formData, 'slug').trim()
  const unitSlug = formString(formData, 'unitSlug').trim()
  if (!isValidSlug(slug) || isReservedSlug(slug)) {
    return { ok: false, error: 'Página inválida.' }
  }
  if (!isValidUnitSlug(unitSlug) || isReservedUnitSlug(unitSlug)) {
    return { ok: false, error: 'Unidade inválida.' }
  }

  const summary = await getPublicOrgSummary(slug)
  if (!summary) return { ok: false, error: 'Estabelecimento indisponível.' }
  const { org } = summary

  const fields = parseWizardFields(formData)
  if (typeof fields === 'string') return { ok: false, error: fields }
  const { serviceId, memberOperationId, startAtDate } = fields

  const session = await getSessionUser()
  if (!session) return { ok: false, kind: 'needs-login' }
  const sessionUser = await getUserDoc(session.uid)
  if (!sessionUser || !sessionUser.completionCompleted) {
    return { ok: false, kind: 'needs-completion' }
  }

  const entities = await resolveWizardEntities(org.id, summary.units, fields, unitSlug)
  if (typeof entities === 'string') return { ok: false, error: entities }
  const { unit, service } = entities

  if (!isUnitPubliclyLive(unit)) {
    return { ok: false, error: 'Estabelecimento indisponível.' }
  }
  const unitScope = { id: org.id, timezone: unit.timezone }

  const gridCheck = enforceSlotGrid({
    unit,
    startAt: startAtDate.toISOString(),
    durationMinutes: service.durationMinutes ?? 0,
    surface: 'self_book',
    orgId: org.id,
    userId: session.uid,
  })
  if (!gridCheck.ok) return { ok: false, error: gridCheck.error }

  const scopeResult = await checkWizardSubscriptionScope({
    org: unitScope,
    session,
    service,
    startAtDate,
  })
  if ('error' in scopeResult) return scopeResult.error

  const limitsErr = await enforceWizardBookingLimits({
    org: unitScope,
    customerId: await findOwnCustomerId(org.id, session.uid),
    startAtDate,
    session,
    bookingLimits: scopeResult.bookingLimits,
  })
  if (limitsErr) return limitsErr

  const attribution = attributionFromParams((k) => formString(formData, k) || null)
  const bookingId = newId()
  const db = await sessionDb()
  const { data, error } = await db.rpc('self_book_appointment', {
    p_org_id: org.id,
    p_unit_id: unit.id,
    p_service_id: serviceId,
    p_member_operation_id: memberOperationId,
    p_appointment_id: bookingId,
    p_start_at: startAtDate.toISOString(),
    p_attribution: attribution,
  })
  if (error) {
    return bookingFailure(error, () =>
      logDoubleBookBlocked(
        {
          orgId: org.id,
          id: bookingId,
          memberOperationId,
          unitId: unit.id,
          startAt: startAtDate.toISOString(),
        },
        `public:${session.uid}`,
        'self_book_wizard',
      ),
    )
  }
  const booked = data[0]
  if (!booked) return { ok: false, error: SLOT_GONE }

  await emitClientFunnelEvent({
    event: 'appointment_created',
    orgId: org.id,
    customerId: booked.customer_id,
    ...channelOf(attribution),
  })

  return { ok: true, bookingId, orgId: org.id, unitSlug: unit.slug }
}
