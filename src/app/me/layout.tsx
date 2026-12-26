import { MeShell } from '@/components/me-shell'
import { getSessionUser } from '@/shared/auth/session'
import { listLinkedOrgIds } from '@/shared/identity/org-links'
import { getUserDoc } from '@/shared/org/membership'
import { isSupabaseConfigured } from '@cbrl/supabase'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { Suspense } from 'react'

export const metadata: Metadata = { robots: { index: false, follow: false } }

export default function MeLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <SignedInMe>{children}</SignedInMe>
    </Suspense>
  )
}

async function SignedInMe({ children }: { children: React.ReactNode }) {
  await connection()
  if (!isSupabaseConfigured()) redirect('/')

  const session = await getSessionUser()
  if (!session) redirect('/login')

  const linkedOrgIds = await listLinkedOrgIds(session.uid)
  if (linkedOrgIds.length === 0) redirect('/')

  const doc = await getUserDoc(session.uid)

  return (
    <MeShell
      user={{
        name: doc?.displayName ?? session.displayName,
        email: doc?.email ?? session.email,
        avatarUrl: doc?.avatarUrl ?? session.picture,
        mobile: doc?.mobile ?? null,
        birthDate: doc?.birthDate ?? null,
      }}
    >
      {children}
    </MeShell>
  )
}
