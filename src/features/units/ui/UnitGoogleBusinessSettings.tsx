'use client'

import { SettingsSectionSkeleton } from '@/components/skeletons/settings-skeleton'
import {
  chooseUnitGoogleBusinessLocation,
  connectUnitGoogleBusiness,
  disconnectUnitGoogleBusiness,
  loadUnitGoogleBusiness,
  saveUnitGoogleBusinessProfile,
  type UnitGoogleBusiness,
  type UnitGoogleBusinessResult,
} from '@/features/units/adapters/unit-google-business.actions'
import {
  GOOGLE_BUSINESS_DESCRIPTION_MAX_LENGTH,
  GOOGLE_BUSINESS_WEBSITE_MAX_LENGTH,
} from '@/features/units/core/google-business'
import { useAutosaveForm } from '@/hooks/use-autosave-form'
import {
  Badge,
  Button,
  GoogleIcon,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsGroup,
  SettingsItem,
  Textarea,
} from '@cbrl/design'
import { useEffect, useState, useTransition } from 'react'

type Loaded = { unitId: string; data: UnitGoogleBusiness | null }

/**
 * @remarks The unit's Google Business Profile: Oilio is the source of truth,
 * so hours, closures, phone, website and description are pushed to Google and
 * the booking page becomes the "Agendar" button. Hidden while the Google app
 * is not configured.
 */
export function UnitGoogleBusinessSettings({
  unitId,
  canManage,
}: {
  unitId: string
  canManage: boolean
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let live = true
    void loadUnitGoogleBusiness(unitId).then((data) => {
      if (live) setLoaded({ unitId, data })
    })
    return () => {
      live = false
    }
  }, [unitId, version])

  if (loaded?.unitId !== unitId) return <SettingsSectionSkeleton groups={[1]} />
  if (!loaded.data) return null
  const reload = () => setVersion((v) => v + 1)
  const data = loaded.data
  if (data.status === 'disconnected') {
    return <ConnectGroup unitId={unitId} canManage={canManage} />
  }
  if (data.status === 'choosing') {
    return (
      <ChooseGroup
        unitId={unitId}
        canManage={canManage}
        locations={data.locations}
        onDone={reload}
      />
    )
  }
  return (
    <>
      <ConnectedGroup
        key={`${data.websiteUri ?? ''}:${data.description ?? ''}`}
        unitId={unitId}
        canManage={canManage}
        data={data}
      />
      <DisconnectGroup unitId={unitId} canManage={canManage} onDone={reload} />
    </>
  )
}

function useResultAction(run: (formData: FormData) => Promise<UnitGoogleBusinessResult>) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  function action(formData: FormData) {
    if (pending) return
    setError(null)
    startTransition(async () => {
      const result = await run(formData)
      if (!result.ok) setError(result.error)
    })
  }
  return { action, pending, error }
}

function ConnectGroup({ unitId, canManage }: { unitId: string; canManage: boolean }) {
  const { action, pending, error } = useResultAction(() => connectUnitGoogleBusiness(unitId))
  return (
    <SettingsGroup title="Perfil no Google" action={<Badge variant="secondary">Desligado</Badge>}>
      <SettingsItem
        label="Conectar o Perfil da Empresa"
        layout="stacked"
        description={
          error ??
          'O Oilio passa a cuidar do horário, dos fechamentos, do telefone, do site e da descrição da unidade no Google, e coloca o botão “Agendar” com a sua página de agendamento. Alterações feitas direto no Google são substituídas pelas do Oilio.'
        }
      >
        <form action={action}>
          <Button type="submit" variant="outline" disabled={!canManage || pending}>
            <GoogleIcon aria-hidden="true" />
            Conectar com o Google
          </Button>
        </form>
      </SettingsItem>
    </SettingsGroup>
  )
}

function ChooseGroup({
  unitId,
  canManage,
  locations,
  onDone,
}: {
  unitId: string
  canManage: boolean
  locations: { name: string; title: string }[]
  onDone: () => void
}) {
  const { action, pending, error } = useResultAction(async (formData) => {
    const result = await chooseUnitGoogleBusinessLocation(unitId, formData)
    if (result.ok) onDone()
    return result
  })
  const disconnect = useResultAction(async () => {
    const result = await disconnectUnitGoogleBusiness(unitId)
    if (result.ok) onDone()
    return result
  })
  return (
    <SettingsGroup
      title="Perfil no Google"
      action={<Badge variant="secondary">Falta escolher</Badge>}
    >
      <SettingsItem
        htmlFor="unit-google-business-location"
        label="Qual perfil é desta unidade?"
        layout="stacked"
        description={
          error ??
          disconnect.error ??
          (locations.length === 0
            ? 'Essa conta do Google não gerencia nenhum Perfil da Empresa. Cancele e conecte com a conta dona do perfil.'
            : 'Escolha o perfil que o Oilio vai manter atualizado.')
        }
      >
        <div className="flex w-full flex-col gap-2 sm:flex-row">
          {locations.length > 0 ? (
            <form action={action} className="flex w-full flex-col gap-2 sm:flex-row">
              <Select name="location" defaultValue={locations[0]?.name} disabled={!canManage}>
                <SelectTrigger id="unit-google-business-location" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {locations.map((l) => (
                    <SelectItem key={l.name} value={l.name}>
                      {l.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button type="submit" disabled={!canManage || pending}>
                Usar este perfil
              </Button>
            </form>
          ) : null}
          <form action={disconnect.action}>
            <Button type="submit" variant="outline" disabled={!canManage || disconnect.pending}>
              Cancelar
            </Button>
          </form>
        </div>
      </SettingsItem>
    </SettingsGroup>
  )
}

function syncLabel(data: Extract<UnitGoogleBusiness, { status: 'connected' }>): string {
  if (data.lastError) return 'O Google recusou a última atualização. Tentamos de novo sozinhos.'
  if (data.syncPending) return 'Enviando as alterações para o Google…'
  if (data.syncedAt) {
    return `Atualizado no Google em ${new Date(data.syncedAt).toLocaleString('pt-BR', {
      dateStyle: 'short',
      timeStyle: 'short',
    })}.`
  }
  return 'Aguardando o primeiro envio ao Google.'
}

function ConnectedGroup({
  unitId,
  canManage,
  data,
}: {
  unitId: string
  canManage: boolean
  data: Extract<UnitGoogleBusiness, { status: 'connected' }>
}) {
  const { formProps, error, pending, saveAction } = useAutosaveForm(
    (formData) => saveUnitGoogleBusinessProfile(unitId, formData),
    'Perfil do Google salvo',
  )
  return (
    <form {...formProps} className="contents" aria-busy={pending}>
      {saveAction}
      <fieldset disabled={!canManage} className="contents">
        <SettingsGroup
          title="Perfil no Google"
          action={
            data.lastError ? (
              <Badge variant="destructive">Com erro</Badge>
            ) : (
              <Badge variant="success">Conectado</Badge>
            )
          }
        >
          <SettingsItem label={data.locationTitle} layout="stacked" description={syncLabel(data)}>
            <span className="text-muted-foreground text-sm">
              Horário, fechamentos e telefone vêm da unidade. O botão “Agendar” aparece quando o
              agendamento online está publicado.
            </span>
          </SettingsItem>
          <SettingsItem
            htmlFor="unit-google-business-website"
            label="Site"
            layout="stacked"
            description={error ?? 'Deixe vazio para tirar o site do perfil.'}
          >
            <Input
              autoComplete="off"
              id="unit-google-business-website"
              name="websiteUri"
              inputMode="url"
              spellCheck={false}
              defaultValue={data.websiteUri ?? ''}
              placeholder="https://"
              maxLength={GOOGLE_BUSINESS_WEBSITE_MAX_LENGTH}
              aria-invalid={error ? true : undefined}
            />
          </SettingsItem>
          <SettingsItem
            htmlFor="unit-google-business-description"
            label="Descrição"
            layout="stacked"
            description="Até 750 caracteres, sem links nem promoções (regra do Google)."
          >
            <Textarea
              autoComplete="off"
              id="unit-google-business-description"
              name="description"
              rows={4}
              defaultValue={data.description ?? ''}
              maxLength={GOOGLE_BUSINESS_DESCRIPTION_MAX_LENGTH}
            />
          </SettingsItem>
        </SettingsGroup>
      </fieldset>
    </form>
  )
}

function DisconnectGroup({
  unitId,
  canManage,
  onDone,
}: {
  unitId: string
  canManage: boolean
  onDone: () => void
}) {
  const { action, pending, error } = useResultAction(async () => {
    const result = await disconnectUnitGoogleBusiness(unitId)
    if (result.ok) onDone()
    return result
  })
  return (
    <SettingsGroup>
      <SettingsItem
        label="Desconectar do Google"
        layout="stacked"
        description={
          error ??
          'O Oilio para de atualizar o perfil e apaga o acesso à sua conta do Google. O que já está no Google continua lá.'
        }
      >
        <form action={action}>
          <Button type="submit" variant="outline" disabled={!canManage || pending}>
            Desconectar
          </Button>
        </form>
      </SettingsItem>
    </SettingsGroup>
  )
}
