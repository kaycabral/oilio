'use client'

import { checkOrgLogoInput, receiptLogoStatus } from '@/features/company/core/org-logo'
import { putFile, toHighContrastLogo, toWebpLogo } from '@/features/company/ui/logo-image'
import { OrgLogoForms, orgLogoFormIds, useOrgLogo } from '@/features/company/ui/OrgLogoField'
import { Button, SettingsGroup, SettingsItem, Switch } from '@cbrl/design'
import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'

const IDS = orgLogoFormIds('receipt')

type Draft = {
  original: File
  originalUrl: string
  contrast: File | null
  contrastUrl: string | null
}

function ReceiptPreview({ src, alt }: { src: string | null; alt: string }) {
  return (
    <div className="bg-card relative flex h-16 w-24 items-center justify-center rounded-md border">
      {src ? (
        <Image src={src} alt={alt} fill unoptimized className="object-contain p-1 grayscale" />
      ) : (
        <span className="text-muted-foreground text-xs">Sem logo</span>
      )}
    </div>
  )
}

async function prepareDraft(picked: File): Promise<Draft | string> {
  const invalid = checkOrgLogoInput(picked)
  if (invalid) return invalid
  const [original, contrast] = await Promise.all([toWebpLogo(picked), toHighContrastLogo(picked)])
  if (typeof original === 'string') return original
  const contrastFile = typeof contrast === 'string' ? null : contrast
  return {
    original,
    originalUrl: URL.createObjectURL(original),
    contrast: contrastFile,
    contrastUrl: contrastFile ? URL.createObjectURL(contrastFile) : null,
  }
}

function draftSrc(draft: Draft, highContrast: boolean): string {
  return highContrast && draft.contrastUrl ? draft.contrastUrl : draft.originalUrl
}

function firstError(...errors: (string | null | undefined)[]): string | undefined {
  return errors.find((e): e is string => Boolean(e))
}

export function ReceiptLogoField({
  orgName,
  receiptLogoUrl,
  publicLogoUrl,
  canManage,
}: {
  orgName: string
  receiptLogoUrl: string | null
  publicLogoUrl: string | null
  canManage: boolean
}) {
  const logo = useOrgLogo(receiptLogoUrl)
  const pickerRef = useRef<HTMLInputElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const submitRef = useRef<HTMLButtonElement>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [highContrast, setHighContrast] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [preparing, setPreparing] = useState(false)

  useEffect(() => {
    if (!draft) return
    return () => {
      URL.revokeObjectURL(draft.originalUrl)
      if (draft.contrastUrl) URL.revokeObjectURL(draft.contrastUrl)
    }
  }, [draft])

  const { uploadState, removeState, uploading, removing } = logo
  const busy = preparing || uploading || removing
  const error = firstError(
    localError,
    uploadState.ok ? undefined : uploadState.error,
    removeState.ok ? undefined : removeState.error,
  )
  const previewSrc = draft ? draftSrc(draft, highContrast) : (receiptLogoUrl ?? publicLogoUrl)
  const status = receiptLogoStatus({ drafting: Boolean(draft), receiptLogoUrl, publicLogoUrl })

  async function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    event.stopPropagation()
    const picked = event.target.files?.[0]
    event.target.value = ''
    if (!picked) return
    setLocalError(null)
    setPreparing(true)
    const next = await prepareDraft(picked)
    setPreparing(false)
    if (typeof next === 'string') {
      setLocalError(next)
      return
    }
    setHighContrast(false)
    setDraft(next)
  }

  function onSave() {
    if (!draft) return
    putFile(fileRef.current, highContrast && draft.contrast ? draft.contrast : draft.original)
    submitRef.current?.click()
    setDraft(null)
  }

  return (
    <>
      <OrgLogoForms
        kind="receipt"
        uploadAction={logo.uploadAction}
        removeAction={logo.removeAction}
      />
      <SettingsGroup title="Logo do cupom fiscal">
        <SettingsItem
          label="Logo no cupom"
          description={error ?? status}
          leading={<ReceiptPreview src={previewSrc} alt={`Logo do cupom de ${orgName}`} />}
        >
          <div className="flex flex-wrap gap-2">
            <input
              ref={pickerRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              tabIndex={-1}
              aria-label="Arquivo da logo do cupom"
              onChange={(event) => void onPick(event)}
            />
            <input ref={fileRef} type="file" name="logo" form={IDS.upload} hidden />
            <button ref={submitRef} type="submit" form={IDS.upload} hidden />
            {draft ? (
              <>
                <Button type="button" onClick={onSave} disabled={busy}>
                  Salvar
                </Button>
                <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
                  Cancelar
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  pending={preparing || uploading}
                  disabled={busy || !canManage}
                  onClick={() => pickerRef.current?.click()}
                >
                  {receiptLogoUrl ? 'Trocar' : 'Enviar outra logo'}
                </Button>
                {receiptLogoUrl ? (
                  <Button
                    type="submit"
                    form={IDS.remove}
                    variant="ghost"
                    pending={removing}
                    disabled={busy || !canManage}
                  >
                    Usar a do negócio
                  </Button>
                ) : null}
              </>
            )}
          </div>
        </SettingsItem>
        {draft?.contrast ? (
          <SettingsItem
            htmlFor="receipt-logo-contrast"
            label="Alto contraste"
            description="Só preto e branco. Ajuda quando a logo sai apagada na impressora."
          >
            <Switch
              id="receipt-logo-contrast"
              checked={highContrast}
              onCheckedChange={setHighContrast}
            />
          </SettingsItem>
        ) : null}
      </SettingsGroup>
    </>
  )
}
