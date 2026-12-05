import { LoginForm } from '@/components/LoginForm'
import { getSessionUser } from '@/shared/auth/session'
import { toRoute } from '@/shared/routes'
import { safeNext } from '@cbrl/next'
import { isSupabaseConfigured } from '@cbrl/supabase'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'

type SearchParams = Promise<{ next?: string | string[] }>

async function SignedOutOnly({ searchParams }: { searchParams: SearchParams }) {
  if (await getSessionUser()) {
    const { next } = await searchParams
    redirect(toRoute(safeNext(next, '/dashboard')))
  }
  return <LoginForm />
}

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  if (!isSupabaseConfigured()) redirect('/')

  return (
    <Suspense fallback={null}>
      <SignedOutOnly searchParams={searchParams} />
    </Suspense>
  )
}
