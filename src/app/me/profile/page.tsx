import { AccountProfile } from '@/features/settings/ui/AccountProfile'
import { getSessionUser } from '@/shared/auth/session'
import { getUserDoc } from '@/shared/org/membership'
import { Main } from '@cbrl/design'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'

export const metadata: Metadata = { title: 'Meu perfil' }

export default async function MeProfilePage() {
  await connection()
  const session = await getSessionUser()
  if (!session) redirect('/login')

  const user = await getUserDoc(session.uid)
  if (!user) redirect('/login')

  return (
    <Main width="narrow">
      <div className="space-y-6">
        <header>
          <h1 className="text-2xl font-semibold">Meu perfil</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Corrija seus dados pessoais (LGPD, art. 18). A alteração reflete em todas as telas onde
            seu nome aparece.
          </p>
        </header>

        <AccountProfile
          account={{ name: user.displayName, email: user.email, avatarUrl: user.avatarUrl }}
          defaults={{
            name: user.displayName ?? '',
            mobile: user.mobile ?? '',
            birthDate: user.birthDate ?? '',
          }}
        />
      </div>
    </Main>
  )
}
