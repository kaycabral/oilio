'use server'

import { changedProfileFields, parseProfileForm } from '@/features/settings/core/profile-form'
import { getSessionUser } from '@/shared/auth/session'
import { getUserById, patchUser } from '@/shared/db/users'
import { getUserMemberships } from '@/shared/org/membership'
import { logPiiAudit } from '@/shared/privacy/pii-audit'

export type UpdateProfileResult = { ok: true } | { ok: false; error: string }

export async function updateProfile(formData: FormData): Promise<UpdateProfileResult> {
  const session = await getSessionUser()
  if (!session) return { ok: false, error: 'Sessão expirada' }

  const user = await getUserById(session.uid)
  if (!user) return { ok: false, error: 'Usuário não encontrado' }
  if (user.anonymizedAt) return { ok: false, error: 'Conta anonimizada não pode ser editada' }

  const isMember = (await getUserMemberships(session.uid)).length > 0
  const parsed = parseProfileForm(formData, { birthDateRequired: !isMember })
  if (typeof parsed === 'string') return { ok: false, error: parsed }

  const fieldsChanged = changedProfileFields(parsed, user)

  const now = new Date().toISOString()
  await patchUser(
    session.uid,
    {
      display_name: parsed.name,
      mobile: parsed.mobile,
      birth_date: parsed.birthDate,
    },
    now,
  )

  if (fieldsChanged.length > 0) {
    logPiiAudit('pii_rectified', {
      orgId: user.currentOrgId,
      subjectRef: session.uid,
      scope: 'account',
      requestedBy: session.uid,
      fieldsChanged,
    })
  }

  return { ok: true }
}
