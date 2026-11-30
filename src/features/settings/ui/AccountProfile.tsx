'use client'

import { PhoneInput } from '@/components/PhoneInput'
import { updateProfile } from '@/features/settings/adapters/profile.actions'
import { useAutosaveForm } from '@/hooks/use-autosave-form'
import { AccountSettings, DateField, Input, SettingsItem, type SettingsAccount } from '@cbrl/design'
import { useId } from 'react'

export type ProfileDefaults = { name: string; mobile: string; birthDate: string }

export function AccountProfile({
  account,
  defaults,
}: {
  account: SettingsAccount
  defaults: ProfileDefaults
}) {
  const uid = useId()
  const { formProps, error, pending, saveSoon } = useAutosaveForm(
    updateProfile,
    'Perfil atualizado.',
  )
  const today = new Date().toISOString().slice(0, 10)

  return (
    <form {...formProps} className="contents" aria-busy={pending}>
      <AccountSettings
        account={account}
        profileRows={
          <>
            <SettingsItem
              htmlFor={`${uid}-profile-name`}
              label="Nome completo"
              description={error ?? 'Como você aparece para sua equipe'}
            >
              <Input
                id={`${uid}-profile-name`}
                name="name"
                defaultValue={defaults.name}
                required
                minLength={2}
              />
            </SettingsItem>
            <SettingsItem
              htmlFor={`${uid}-profile-mobile`}
              label="Celular"
              description="Usado para login e notificações"
            >
              <PhoneInput
                id={`${uid}-profile-mobile`}
                name="mobile"
                defaultValue={defaults.mobile}
                required
              />
            </SettingsItem>
            <SettingsItem htmlFor={`${uid}-profile-birthDate`} label="Data de nascimento">
              <DateField
                id={`${uid}-profile-birthDate`}
                name="birthDate"
                defaultValue={defaults.birthDate}
                required
                max={today}
                captionLayout="dropdown"
                onValueChange={saveSoon}
              />
            </SettingsItem>
          </>
        }
      />
    </form>
  )
}
