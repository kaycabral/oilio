import { Address, isReservedSlug, isUnitPubliclyLive, UnitAgendaConfig } from '@/domain'
import { anonDb } from '@/shared/db/client'
import { must } from '@/shared/db/query'
import type { PublicPagePath } from '@/shared/seo/sitemap-entries'
import 'server-only'

/** @remarks Org and unit slugs of every unit that is published and live, the same gate as the public page. */
export async function listLivePublicPages(): Promise<PublicPagePath[]> {
  const db = await anonDb()
  const units = must(await db.from('units').select('org_id, slug, address, agenda'))
  const live = units.filter((row) => {
    const address = Address.safeParse(row.address)
    const agenda = UnitAgendaConfig.safeParse(row.agenda)
    return (
      address.success &&
      agenda.success &&
      isUnitPubliclyLive({ address: address.data, agenda: agenda.data })
    )
  })
  if (live.length === 0) return []
  const orgIds = [...new Set(live.map((row) => row.org_id))]
  const orgs = must(await db.from('orgs').select('org_id, slug').in('org_id', orgIds))
  const slugByOrg = new Map(orgs.map((org) => [org.org_id, org.slug] as const))
  return live.flatMap((row) => {
    const slug = slugByOrg.get(row.org_id)
    return slug && !isReservedSlug(slug) ? [{ slug, unitSlug: row.slug }] : []
  })
}
