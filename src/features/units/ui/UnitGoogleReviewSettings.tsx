'use client'

import { SettingsSectionSkeleton } from '@/components/skeletons/settings-skeleton'
import { GOOGLE_REVIEW_URL_MAX_LENGTH, parseGoogleReviewUrl } from '@/domain'
import {
  loadUnitGoogleReview,
  saveUnitGoogleReview,
} from '@/features/units/adapters/unit-google-review.actions'
import { useAutosaveForm } from '@/hooks/use-autosave-form'
import { Badge, Button, Input, SettingsGroup, SettingsItem } from '@cbrl/design'
import { ExternalLink } from 'lucide-react'
import { useEffect, useState } from 'react'

type Loaded = { unitId: string; url: string | null }

/** @remarks The unit's "review us on Google" link: offered on WhatsApp to the customer once a sale is closed. */
export function UnitGoogleReviewSettings({
  unitId,
  canManage,
}: {
  unitId: string
  canManage: boolean
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  useEffect(() => {
    let live = true
    void loadUnitGoogleReview(unitId).then((data) => {
      if (live) setLoaded({ unitId, url: data?.url ?? null })
    })
    return () => {
      live = false
    }
  }, [unitId])

  if (loaded?.unitId !== unitId) return <SettingsSectionSkeleton groups={[1]} />
  return (
    <GoogleReviewForm
      key={loaded.url ?? ''}
      unitId={unitId}
      url={loaded.url}
      canManage={canManage}
      onSaved={(url) => setLoaded({ unitId, url })}
    />
  )
}

function GoogleReviewForm({
  unitId,
  url,
  canManage,
  onSaved,
}: {
  unitId: string
  url: string | null
  canManage: boolean
  onSaved: (url: string | null) => void
}) {
  const { formProps, error, pending, saveAction } = useAutosaveForm(async (formData) => {
    const result = await saveUnitGoogleReview(unitId, formData)
    const raw = formData.get('googleReviewUrl')
    const parsed = parseGoogleReviewUrl(typeof raw === 'string' ? raw : '')
    if (result.ok && parsed.ok && parsed.url !== url) onSaved(parsed.url)
    return result
  }, 'Link de avaliação salvo')

  return (
    <form {...formProps} className="contents" aria-busy={pending}>
      {saveAction}
      <fieldset disabled={!canManage} className="contents">
        <SettingsGroup
          title="Avaliações no Google"
          action={
            url ? (
              <Badge variant="success">Ativo</Badge>
            ) : (
              <Badge variant="secondary">Desligado</Badge>
            )
          }
        >
          <SettingsItem
            htmlFor="unit-google-review-url"
            label="Link para avaliar"
            layout="stacked"
            info="No seu Perfil da Empresa no Google, toque em “Pedir avaliações” e copie o link."
            description={
              error ??
              'Depois de fechar uma venda com cliente, aparece o botão para pedir a avaliação pelo WhatsApp. Deixe vazio para desligar.'
            }
          >
            <div className="flex w-full flex-col gap-2 sm:flex-row">
              <Input
                autoComplete="off"
                id="unit-google-review-url"
                name="googleReviewUrl"
                inputMode="url"
                spellCheck={false}
                defaultValue={url ?? ''}
                placeholder="https://g.page/r/.../review"
                maxLength={GOOGLE_REVIEW_URL_MAX_LENGTH}
                aria-invalid={error ? true : undefined}
              />
              {url ? (
                <Button asChild variant="outline">
                  <a href={url} target="_blank" rel="noreferrer">
                    <ExternalLink aria-hidden="true" />
                    Testar link
                  </a>
                </Button>
              ) : null}
            </div>
          </SettingsItem>
        </SettingsGroup>
      </fieldset>
    </form>
  )
}
