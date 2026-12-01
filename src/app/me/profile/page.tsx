import { toRoute } from '@/shared/routes'
import { redirect } from 'next/navigation'

export default function MeProfilePage() {
  redirect(toRoute('/me/appointments#settings/account'))
}
