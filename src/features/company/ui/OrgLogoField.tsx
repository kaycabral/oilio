'use client'

import {
  type OrgLogoActionState,
  removeOrgLogo,
  uploadOrgLogo,
} from '@/features/company/adapters/org-logo.actions'
import {
  ORG_LOGO_MAX_BYTES,
  ORG_LOGO_MAX_SIDE,
  checkOrgLogoInput,
  fitWithin,
} from '@/features/company/core/org-logo'
import { Avatar, AvatarFallback, AvatarImage, Button, SettingsItem } from '@cbrl/design'
import { useActionState, useRef, useState } from 'react'

const UPLOAD_FORM = 'org-logo-upload'
const REMOVE_FORM = 'org-logo-remove'
const QUALITIES = [0.9, 0.8, 0.65, 0.5]

async function toWebp(file: File): Promise<File | string> {
  const bitmap = await createImageBitmap(file).catch(() => null)
  if (!bitmap) return 'Não foi possível ler essa imagem.'
  const size = fitWithin(bitmap.width, bitmap.height, ORG_LOGO_MAX_SIDE)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return 'Não foi possível ler essa imagem.'
  ctx.drawImage(bitmap, 0, 0, size.width, size.height)
  bitmap.close()
  for (const quality of QUALITIES) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', quality),
    )
    if (blob && blob.type === 'image/webp' && blob.size <= ORG_LOGO_MAX_BYTES) {
      return new File([blob], 'logo.webp', { type: 'image/webp' })
    }
  }
  return 'Não foi possível reduzir a imagem para 256 KB.'
}

export function OrgLogoForms({
  uploadAction,
  removeAction,
}: {
  uploadAction: (formData: FormData) => void
  removeAction: (formData: FormData) => void
}) {
  return (
    <>
      <form id={UPLOAD_FORM} action={uploadAction} hidden />
      <form id={REMOVE_FORM} action={removeAction} hidden />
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
    const result = await toWebp(picked)
    setPreparing(false)
    if (typeof result === 'string') {
      setLocalError(result)
      return
    }
    const target = fileRef.current
    if (!target) return
    const transfer = new DataTransfer()
    transfer.items.add(result)
    target.files = transfer.files
    submitRef.current?.click()
  }

  return (
    <SettingsItem
      label="Logo"
      description={error ?? 'PNG, JPG ou WebP. Usada no cupom fiscal e na página pública.'}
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
