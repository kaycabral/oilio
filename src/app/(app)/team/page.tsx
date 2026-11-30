import { settingsUrl } from '@/features/settings/core/settings-sections'
import { requireManagerPage } from '@/shared/org/membership'
import { toRoute } from '@/shared/routes'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'

export default async function Page() {
  await connection()
  await requireManagerPage()
  redirect(toRoute(settingsUrl('team')))
}
