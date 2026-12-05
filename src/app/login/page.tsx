import { LoginForm } from '@/components/LoginForm'
import { getSessionUser } from '@/shared/auth/session'
import { toRoute } from '@/shared/routes'
import { safeNext } from '@cbrl/next'
import { isSupabaseConfigured } from '@cbrl/supabase'
import { redirect } from 'next/navigation'
import { Suspense } from 'react'

type LoginPageProps = { searchParams: Promise<{ next?: string | string[] }> }

export default async function LoginPage({ searchParams }: LoginPageProps) {
  if (!isSupabaseConfigured()) redirect('/')

  if (await getSessionUser()) {
    const { next } = await searchParams
    redirect(toRoute(safeNext(next, '/dashboard')))
  }

  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  )
}
