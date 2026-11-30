import { settingsUrl } from '@/features/settings/core/settings-sections'
import { toRoute } from '@/shared/routes'
import { redirect } from 'next/navigation'

export default function UnitsPage() {
  redirect(toRoute(settingsUrl('organizations')))
}
