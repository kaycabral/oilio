'use server'

import { normalizeOrgBranding } from '@/domain'
import {
  ORG_LOGO_BUCKET,
  ORG_LOGO_FIELDS,
  type OrgLogoKind,
  checkOrgLogoFile,
  orgLogoPath,
  orgLogoPathFromUrl,
  parseOrgLogoKind,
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

async function setLogoUrl(db: OilioClient, orgId: string, kind: OrgLogoKind, url: string | null) {
  const row = must(await db.from('orgs').select('branding').eq('org_id', orgId).single())
  const branding = normalizeOrgBranding(row.branding)
  const field = ORG_LOGO_FIELDS[kind]
  const previous = orgLogoPathFromUrl(branding[field], orgId)
  must(
    await db
      .from('orgs')
      .update({ branding: toJsonValue({ ...branding, [field]: url }) })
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
  const kind = parseOrgLogoKind(formData.get('kind'))
  const path = orgLogoPath(orgId, check.mime, Date.now(), kind)
  try {
    const db = await sessionDb()
    const bucket = db.storage.from(ORG_LOGO_BUCKET)
    const uploaded = await bucket.upload(path, file, { contentType: check.mime, upsert: false })
    if (uploaded.error) throw uploaded.error
    const logoUrl = bucket.getPublicUrl(path).data.publicUrl
    const previous = await setLogoUrl(db, orgId, kind, logoUrl)
    if (previous && previous !== path) await bucket.remove([previous])
    revalidatePath('/', 'layout')
    return { ok: true }
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}

export async function removeOrgLogo(
  _prev: OrgLogoActionState,
  formData: FormData,
): Promise<OrgLogoActionState> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return { ok: false, error: r.error }
  const orgId = r.ctx.membership.orgId
  const kind = parseOrgLogoKind(formData.get('kind'))
  try {
    const db = await sessionDb()
    const previous = await setLogoUrl(db, orgId, kind, null)
    if (previous) await db.storage.from(ORG_LOGO_BUCKET).remove([previous])
    revalidatePath('/', 'layout')
    return { ok: true }
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }
}
