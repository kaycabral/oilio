'use client'

import { PhoneInput } from '@/components/PhoneInput'
import { deleteAccountAction } from '@/features/settings/adapters/privacy.actions'
import { updateProfile } from '@/features/settings/adapters/profile.actions'
import { useAutosaveForm } from '@/hooks/use-autosave-form'
import { AccountSettings, DateField, Input, SettingsItem, type SettingsAccount } from '@cbrl/design'
import { useId } from 'react'

export type ProfileDefaults = { name: string; mobile: string; birthDate: string }

export function AccountProfile({
  account,
  defaults,
  birthDateRequired = true,
}: {
  account: SettingsAccount
  defaults: ProfileDefaults
  birthDateRequired?: boolean
}) {
  const uid = useId()
  const { formProps, error, pending, saveSoon, saveAction } = useAutosaveForm(
    updateProfile,
    'Perfil atualizado.',
  )
  const today = new Date().toISOString().slice(0, 10)

  return (
    <form {...formProps} className="contents" aria-busy={pending}>
      {saveAction}
      <AccountSettings
        account={account}
        onDeleteAccount={deleteAccountAction}
        profileRows={
          <>
            <SettingsItem
              htmlFor={`${uid}-profile-name`}
              label="Nome completo"
              description={error ?? undefined}
            >
              <Input
                autoComplete="off"
                id={`${uid}-profile-name`}
                name="name"
                defaultValue={defaults.name}
                required
                minLength={2}
              />
            </SettingsItem>
            <SettingsItem htmlFor={`${uid}-profile-mobile`} label="Celular">
              <PhoneInput
                autoComplete="off"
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
                required={birthDateRequired}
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
