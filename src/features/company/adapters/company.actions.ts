'use server'

import { type Vertical, VERTICALS, normalizeOrgBranding } from '@/domain'
import { parseBranding, parseWebsite } from '@/features/company/core/company-form'
import { sessionDb } from '@/shared/db/client'
import type { TablesUpdate } from '@/shared/db/database.types'
import { toJsonValue } from '@/shared/db/mappers/json'
import { must } from '@/shared/db/query'
import { classifyError } from '@/shared/errors/classify'
import { messageForCategory } from '@/shared/errors/messages'
import { formString } from '@/shared/form-data'
import { requireCan } from '@/shared/org/membership'
import { revalidatePath } from 'next/cache'

function isVertical(value: string): value is Vertical {
  return (VERTICALS as readonly string[]).includes(value)
}

export type UpdateCompanyResult = { ok: true } | { ok: false; error: string }

export async function updateCompany(formData: FormData): Promise<UpdateCompanyResult> {
  const r = await requireCan('canManageOperators')
  if (!r.ok) return r

  const name = formString(formData, 'name').trim()
  const verticalRaw = formString(formData, 'vertical')
  if (name.length < 2) return { ok: false, error: 'Name is too short' }
  if (!isVertical(verticalRaw)) return { ok: false, error: 'Invalid vertical' }
  const vertical: Vertical = verticalRaw

  const orgId = r.ctx.membership.orgId

  const branding = parseBranding(formData)
  if (typeof branding === 'string') return { ok: false, error: branding }
  const website = parseWebsite(formData)
  if (typeof website === 'string') return { ok: false, error: website }

  const patch: TablesUpdate<'orgs'> = { name, vertical }
  if ('website' in website) patch.website = website.website
  try {
    const db = await sessionDb()
    if ('branding' in branding) {
      const row = must(await db.from('orgs').select('branding').eq('org_id', orgId).single())
      const { logoUrl, receiptLogoUrl } = normalizeOrgBranding(row.branding)
      patch.branding = toJsonValue({ ...branding.branding, logoUrl, receiptLogoUrl })
    }
    must(await db.from('orgs').update(patch).eq('org_id', orgId))
  } catch (err) {
    return { ok: false, error: messageForCategory(classifyError(err)) }
  }

  revalidatePath('/', 'layout')
  return { ok: true }
}
