'use server'

import { canAccessUnit, isUnitBookable, operatesCrossUnit } from '@/domain'
import { getUnitPublishReadiness } from '@/features/units/adapters/units.actions'
import type { UnitPublishReadiness } from '@/features/units/core/publish-readiness'
import { getSessionUser } from '@/shared/auth/session'
import { buildClientInviteUrl } from '@/shared/invite/client-invite'
import { getActiveOrgContext } from '@/shared/org/membership'
import { getOrg } from '@/shared/org/org'
import { getUnitById } from '@/shared/org/unit-read'
import { resolveBaseUrl } from '@/shared/site-url'
import QRCode from 'qrcode'

export type UnitBookingQr = { url: string; svg: string; unitSlug: string }

export type UnitBookingData = {
  readiness: UnitPublishReadiness
  qr: UnitBookingQr | null
}

async function bookingQr(orgSlug: string, unitSlug: string): Promise<UnitBookingQr> {
  const url = buildClientInviteUrl(await resolveBaseUrl(), {
    orgSlug,
    intent: 'signup',
    attribution: {
      source: 'qr',
      medium: 'invite',
      campaign: null,
      content: null,
      term: null,
      actorId: null,
      intent: 'signup',
    },
  })
  const svg = await QRCode.toString(url, {
    type: 'svg',
    margin: 1,
    width: 240,
    errorCorrectionLevel: 'M',
  })
  return { url, svg, unitSlug }
}

export async function loadUnitBooking(unitId: string): Promise<UnitBookingData | null> {
  const session = await getSessionUser()
  if (!session) return null
  const ctx = await getActiveOrgContext(session.uid)
  if (!ctx) return null
  const { membership } = ctx
  if (!operatesCrossUnit(membership) || !canAccessUnit(membership, unitId)) return null

  const [unit, org] = await Promise.all([
    getUnitById(membership.orgId, unitId),
    getOrg(membership.orgId),
  ])
  if (!unit || unit.agenda.mode !== 'appointment') return null

  const readiness = await getUnitPublishReadiness(membership.orgId, unit.id)
  const qr = isUnitBookable(unit) && org?.slug ? await bookingQr(org.slug, unit.slug) : null
  return { readiness, qr }
}
