'use client'

import {
  type OrgLogoActionState,
  removeOrgLogo,
  uploadOrgLogo,
} from '@/features/company/adapters/org-logo.actions'
import { checkOrgLogoInput, type OrgLogoKind } from '@/features/company/core/org-logo'
import { putFile, toWebpLogo } from '@/features/company/ui/logo-image'
import { Avatar, AvatarFallback, AvatarImage, Button, SettingsItem } from '@cbrl/design'
import { useActionState, useRef, useState } from 'react'

export function orgLogoFormIds(kind: OrgLogoKind) {
  return { upload: `org-logo-upload-${kind}`, remove: `org-logo-remove-${kind}` }
}

const UPLOAD_FORM = orgLogoFormIds('public').upload
const REMOVE_FORM = orgLogoFormIds('public').remove

export function OrgLogoForms({
  uploadAction,
  removeAction,
  kind = 'public',
}: {
  uploadAction: (formData: FormData) => void
  removeAction: (formData: FormData) => void
  kind?: OrgLogoKind
}) {
  const ids = orgLogoFormIds(kind)
  return (
    <>
      <form id={ids.upload} action={uploadAction} hidden>
        <input type="hidden" name="kind" value={kind} />
      </form>
      <form id={ids.remove} action={removeAction} hidden>
        <input type="hidden" name="kind" value={kind} />
      </form>
    </>
  )
}

export function useOrgLogo(initialUrl: string | null) {
  const [uploadState, uploadAction, uploading] = useActionState<OrgLogoActionState, FormData>(
    uploadOrgLogo,
    { ok: false },
  )
  const [removeState, removeAction, removing] = useActionState<OrgLogoActionState, FormData>(
    removeOrgLogo,
    { ok: false },
  )
  return { initialUrl, uploadState, uploadAction, uploading, removeState, removeAction, removing }
}

export function OrgLogoField({
  orgName,
  logo,
}: {
  orgName: string
  logo: ReturnType<typeof useOrgLogo>
}) {
  const pickerRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const submitRef = useRef<HTMLButtonElement>(null)
  const [localError, setLocalError] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)

  const { uploadState, removeState, uploading, removing } = logo
  const current = logo.initialUrl
  const serverError = !uploadState.ok ? uploadState.error : undefined
  const error = localError ?? serverError ?? (!removeState.ok ? removeState.error : undefined)
  const busy = preparing || uploading || removing
  const initial = orgName.trim().charAt(0).toUpperCase() || '?'

  async function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    event.stopPropagation()
    const picked = event.target.files?.[0]
    event.target.value = ''
    if (!picked) return
    const invalid = checkOrgLogoInput(picked)
    if (invalid) {
      setLocalError(invalid)
      return
    }
    setLocalError(null)
    setPreparing(true)
    const result = await toWebpLogo(picked)
    setPreparing(false)
    if (typeof result === 'string') {
      setLocalError(result)
      return
    }
    putFile(fileRef.current, result)
    submitRef.current?.click()
  }

  return (
    <SettingsItem
      label="Logo"
      description={
        error ??
        'PNG, JPG ou WebP. Aparece na página pública e, se não houver logo própria, no cupom fiscal.'
      }
      leading={
        <Avatar size="lg" shape="square">
          {current ? <AvatarImage src={current} alt={`Logo de ${orgName}`} /> : null}
          <AvatarFallback colorSeed={orgName}>{initial}</AvatarFallback>
        </Avatar>
      }
    >
      <div className="flex gap-2">
        <input
          ref={pickerRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-label="Arquivo da logo"
          onChange={(event) => void onPick(event)}
        />
        <input ref={fileRef} type="file" name="logo" form={UPLOAD_FORM} hidden />
        <button ref={submitRef} type="submit" form={UPLOAD_FORM} hidden />
        <Button
          type="button"
          variant="outline"
          pending={preparing || uploading}
          disabled={busy}
          onClick={() => pickerRef.current?.click()}
        >
          {current ? 'Trocar' : 'Enviar logo'}
        </Button>
        {current ? (
          <Button
            type="submit"
            form={REMOVE_FORM}
            variant="ghost"
            pending={removing}
            disabled={busy}
          >
            Remover
          </Button>
        ) : null}
      </div>
    </SettingsItem>
  )
}
