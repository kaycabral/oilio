import { settingsUrl } from '@/features/settings/core/settings-sections'
import { toRoute } from '@/shared/routes'
import { redirect } from 'next/navigation'

export default function NewUnitPage() {
  redirect(toRoute(settingsUrl('organizations')))
}
