import { getSessionUser } from '@/shared/auth/session'
import { resolvePostAuthDestination } from '@/shared/identity/post-auth-destination'
import { redirect } from 'next/navigation'

export default async function StartPage(): Promise<never> {
  const session = await getSessionUser()
  redirect(session ? await resolvePostAuthDestination(session.uid) : '/login')
}
