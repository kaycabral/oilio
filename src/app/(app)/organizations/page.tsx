import { operatesCrossUnit } from '@/domain'
import { settingsUrl } from '@/features/settings/core/settings-sections'
import { requireManagerPage } from '@/shared/org/membership'
import { toRoute } from '@/shared/routes'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'

export default async function Page() {
  await connection()
  const ctx = await requireManagerPage()
  if (!operatesCrossUnit(ctx.membership)) redirect('/agenda')
  redirect(toRoute(settingsUrl('organizations')))
}
