'use server'

import { normalizeOrgBranding } from '@/domain'
import {
  ORG_LOGO_BUCKET,
  checkOrgLogoFile,
  orgLogoPath,
  orgLogoPathFromUrl,
  orgPrintLogoPath,
} from '@/features/company/core/org-logo'
import type { OilioClient } from '@/shared/db/client'
import { sessionDb } from '@/shared/db/client'
import { toJsonValue } from '@/shared/db/mappers/json'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { requireCan } from '@/shared/org/membership'
import { revalidatePath } from 'next/cache'

export type OrgLogoActionState = { ok: boolean; error?: string }

async function setLogoUrl(db: OilioClient, orgId: string, logoUrl: string | null) {
  const row = must(await db.from('orgs').select('branding').eq('org_id', orgId).single())
  const branding = normalizeOrgBranding(row.branding)
  const previous = orgLogoPathFromUrl(branding.logoUrl, orgId)
  must(
    await db
      .from('orgs')
      .update({ branding: toJsonValue({ ...branding, logoUrl }) })
      .eq('org_id', orgId),
  )
  return previous
}

export async function uploadOrgLogo(
  _prev: OrgLogoActionState,
  formData: FormData,
): Promise<OrgLogoActionState> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return { ok: false, error: r.error }
  const file = formData.get('logo')
  if (!(file instanceof File)) return { ok: false, error: 'Escolha uma imagem.' }
  const check = checkOrgLogoFile(file)
  if (!check.ok) return { ok: false, error: check.error }

  const orgId = r.ctx.membership.orgId
  const path = orgLogoPath(orgId, check.mime, Date.now())
  try {
    const db = await sessionDb()
    const bucket = db.storage.from(ORG_LOGO_BUCKET)
    const uploaded = await bucket.upload(path, file, { contentType: check.mime, upsert: false })
    if (uploaded.error) throw uploaded.error
    const print = formData.get('printLogo')
    if (
      print instanceof File &&
      print.size > 0 &&
      checkOrgLogoFile(print).ok &&
      print.type === 'image/png'
    ) {
      const printed = await bucket.upload(orgPrintLogoPath(path), print, {
        contentType: 'image/png',
        upsert: false,
      })
      if (printed.error) throw printed.error
    }
    const logoUrl = bucket.getPublicUrl(path).data.publicUrl
    const previous = await setLogoUrl(db, orgId, logoUrl)
    if (previous && previous !== path) await bucket.remove([previous, orgPrintLogoPath(previous)])
    revalidatePath('/', 'layout')
    return { ok: true }
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}

export async function removeOrgLogo(
  _prev: OrgLogoActionState,
  _formData: FormData,
): Promise<OrgLogoActionState> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return { ok: false, error: r.error }
  const orgId = r.ctx.membership.orgId
  try {
    const db = await sessionDb()
    const previous = await setLogoUrl(db, orgId, null)
    if (previous)
      await db.storage.from(ORG_LOGO_BUCKET).remove([previous, orgPrintLogoPath(previous)])
    revalidatePath('/', 'layout')
    return { ok: true }
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}
