'use server'

import { canAccessUnit } from '@/domain'
import {
  googleBusinessAuthorizeUrl,
  googleBusinessConfig,
  googleBusinessLocations,
  parseGoogleBusinessProfile,
  type GoogleBusinessLocation,
} from '@/features/units/core/google-business'
import { sessionDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formString } from '@/shared/form-data'
import { requireCan } from '@/shared/org/membership'
import { toRoute } from '@/shared/routes'
import { withActionContext } from '@cbrl/log'
import { redirect } from 'next/navigation'

export type UnitGoogleBusinessResult = { ok: true } | { ok: false; error: string }

export type UnitGoogleBusiness =
  | { status: 'disconnected' }
  | { status: 'choosing'; locations: GoogleBusinessLocation[] }
  | {
      status: 'connected'
      locationTitle: string
      websiteUri: string | null
      description: string | null
      syncedAt: string | null
      syncPending: boolean
      lastError: string | null
    }

function currentConfig() {
  return googleBusinessConfig({
    clientId: process.env.GOOGLE_BUSINESS_CLIENT_ID,
    redirectUri: process.env.GOOGLE_BUSINESS_REDIRECT_URI,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  })
}

async function managerOf(unitId: string) {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r
  if (!canAccessUnit(r.ctx.membership, unitId)) {
    return { ok: false as const, error: 'Unidade não encontrada' }
  }
  return r
}

function failure(err: unknown): UnitGoogleBusinessResult {
  return { ok: false, error: messageForCategory(classifyError(err)) }
}

/** @remarks Null while the Google app is not configured: the section stays hidden. */
export async function loadUnitGoogleBusiness(unitId: string): Promise<UnitGoogleBusiness | null> {
  if (!currentConfig()) return null
  const r = await managerOf(unitId)
  if (!r.ok) return null
  const db = await sessionDb()
  const rows = must(
    await db
      .from('unit_google_business')
      .select(
        'status, available_locations, location_title, website_uri, description, synced_at, sync_requested_at, last_error',
      )
      .eq('org_id', r.ctx.membership.orgId)
      .eq('unit_id', unitId)
      .limit(1),
  )
  const row = rows[0]
  if (!row) return { status: 'disconnected' }
  if (row.status !== 'connected') {
    return { status: 'choosing', locations: googleBusinessLocations(row.available_locations) }
  }
  return {
    status: 'connected',
    locationTitle: row.location_title ?? '',
    websiteUri: row.website_uri,
    description: row.description,
    syncedAt: row.synced_at,
    syncPending: row.sync_requested_at !== null,
    lastError: row.last_error,
  }
}

/** @remarks Issues the one-use OAuth state for the unit and sends the manager to Google's consent screen. */
export const connectUnitGoogleBusiness = withActionContext(
  async (unitId: string): Promise<UnitGoogleBusinessResult> => {
    const config = currentConfig()
    if (!config) return { ok: false, error: 'Integração com o Google indisponível.' }
    const r = await managerOf(unitId)
    if (!r.ok) return r
    let state: string
    try {
      const db = await sessionDb()
      const { data, error } = await db.rpc('start_google_business_connect', { p_unit_id: unitId })
      if (error) throw error
      state = data
    } catch (err) {
      return failure(err)
    }
    redirect(toRoute(googleBusinessAuthorizeUrl(config, state)))
  },
)

export const chooseUnitGoogleBusinessLocation = withActionContext(
  async (unitId: string, formData: FormData): Promise<UnitGoogleBusinessResult> => {
    const r = await managerOf(unitId)
    if (!r.ok) return r
    const location = formString(formData, 'location')
    if (!location) return { ok: false, error: 'Escolha o perfil da unidade.' }
    try {
      const db = await sessionDb()
      const { error } = await db.rpc('choose_google_business_location', {
        p_unit_id: unitId,
        p_location_name: location,
      })
      if (error) throw error
    } catch (err) {
      return failure(err)
    }
    return { ok: true }
  },
)

/** @remarks Website and description that Oilio owns on the profile; the database queues the push to Google. */
export const saveUnitGoogleBusinessProfile = withActionContext(
  async (unitId: string, formData: FormData): Promise<UnitGoogleBusinessResult> => {
    const r = await managerOf(unitId)
    if (!r.ok) return r
    const parsed = parseGoogleBusinessProfile(
      formString(formData, 'websiteUri'),
      formString(formData, 'description'),
    )
    if (!parsed.ok) return parsed
    try {
      const db = await sessionDb()
      const updated = must(
        await db
          .from('unit_google_business')
          .update({ website_uri: parsed.websiteUri, description: parsed.description })
          .eq('org_id', r.ctx.membership.orgId)
          .eq('unit_id', unitId)
          .select('unit_id'),
      )
      if (updated.length === 0) return { ok: false, error: 'Perfil do Google não conectado.' }
    } catch (err) {
      return failure(err)
    }
    return { ok: true }
  },
)

/** @remarks Revokes the token at Google and deletes it (LGPD); the profile on Google keeps what was last pushed. */
export const disconnectUnitGoogleBusiness = withActionContext(
  async (unitId: string): Promise<UnitGoogleBusinessResult> => {
    const r = await managerOf(unitId)
    if (!r.ok) return r
    try {
      const db = await sessionDb()
      const { error } = await db.rpc('disconnect_google_business', { p_unit_id: unitId })
      if (error) throw error
    } catch (err) {
      return failure(err)
    }
    return { ok: true }
  },
)
