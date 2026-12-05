import { getSessionUser } from '@/shared/auth/session'
import { resolvePostAuthDestination } from '@/shared/identity/post-auth-destination'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { Suspense } from 'react'

export async function StartRedirect(): Promise<never> {
  await connection()
  const session = await getSessionUser()
  redirect(session ? await resolvePostAuthDestination(session.uid) : '/login')
}

export default function StartPage() {
  return (
    <Suspense fallback={null}>
      <StartRedirect />
    </Suspense>
  )
}
