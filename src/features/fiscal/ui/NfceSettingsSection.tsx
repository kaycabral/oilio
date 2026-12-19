'use client'

import {
  CERTIFICATE_RENEWAL_NOTICE_DAYS,
  certificateDaysLeft,
  type NfceRegistryCheck,
  type NfceSettings,
} from '@/domain'
import type { FiscalSetupHints } from '@/features/fiscal/adapters/load-fiscal-setup'
import {
  checkNfceRegistry,
  saveNfceSettings,
  uploadNfceCertificate,
  voidNfceNumbers,
  type NfceActionResult,
} from '@/features/fiscal/adapters/nfce.actions'
import { cscGuideUrl } from '@/features/fiscal/core/csc-guide'
import { nfceFormDefaults, registryCheckedOn } from '@/features/fiscal/core/fiscal-setup'
import { VOID_REASON_MAX, VOID_REASON_MIN } from '@/features/fiscal/core/nfce-form'
import { EmissionFields, TechnicalBlock } from '@/features/fiscal/ui/disclosure'
import { useNotifyOnSuccess } from '@/features/fiscal/ui/fiscal-changed'
import { DerivedNfceFields, Field } from '@/features/fiscal/ui/nfce-fields'
import { formatCnpj } from '@cbrl/br/tax-id'
import {
  Badge,
  Banner,
  BannerDescription,
  BannerTitle,
  Button,
  Dropzone,
  FieldError,
  FieldLabel,
  Input,
  PasswordInput,
  SettingsBlock,
  SettingsGroup,
  Switch,
} from '@cbrl/design'
import { useActionState, useEffect, useState } from 'react'
import { toast } from 'sonner'

const IDLE: NfceActionResult = { ok: true }

type SettingsSubmission = {
  result: NfceActionResult
  submitted: { enabled: boolean } | null
  count: number
}

function useResultToast(state: NfceActionResult) {
  useNotifyOnSuccess(state)
  useEffect(() => {
    if (state.ok && state.message) toast.success(state.message)
  }, [state])
}

export function NfceSettingsSection({
  unitId,
  settings,
  hints,
  state,
  canManage,
}: {
  unitId: string
  settings: NfceSettings | null
  hints: FiscalSetupHints
  state: string
  canManage: boolean
}) {
  const { tax } = nfceFormDefaults(settings, hints.regime, hints.internalIcmsRate)
  const [certificateState, certificateAction, certificatePending] = useActionState(
    (_: NfceActionResult, formData: FormData) => uploadNfceCertificate(formData),
    IDLE,
  )
  const [settingsSubmission, settingsAction, settingsPending] = useActionState(
    async (previous: SettingsSubmission, formData: FormData): Promise<SettingsSubmission> => ({
      result: await saveNfceSettings(formData),
      submitted: { enabled: formData.get('enabled') === 'on' },
      count: previous.count + 1,
    }),
    { result: IDLE, submitted: null, count: 0 },
  )
  const settingsState = settingsSubmission.result
  const switches = settingsSubmission.submitted ?? { enabled: settings?.enabled ?? false }
  const [voidState, voidAction, voidPending] = useActionState(
    (_: NfceActionResult, formData: FormData) => voidNfceNumbers(formData),
    IDLE,
  )
  const [picked, setPicked] = useState<{
    name: string | null
    rejected: boolean
    state: NfceActionResult
  } | null>(null)
  const pick = picked?.state === certificateState ? picked : null
  const [enabledView, setEnabledView] = useState<{ count: number; enabled: boolean } | null>(null)
  const enabled =
    enabledView?.count === settingsSubmission.count ? enabledView.enabled : switches.enabled
  useResultToast(certificateState)
  useResultToast(settingsState)
  useResultToast(voidState)

  const hasCertificate = settings?.certificateNotAfter != null
  const daysLeft = certificateDaysLeft(settings?.certificateNotAfter ?? null, new Date())

  return (
    <>
      <SettingsGroup title="Certificado digital A1">
        <SettingsBlock>
          <form action={certificateAction} className="flex flex-col gap-3">
            <input type="hidden" name="unitId" value={unitId} />
            <fieldset disabled={!canManage || certificatePending} className="contents">
              {hasCertificate ? (
                <p className="text-ui">
                  CNPJ {formatCnpj(settings.certificateCnpj ?? '')}, válido até{' '}
                  {new Date(settings.certificateNotAfter ?? '').toLocaleDateString('pt-BR')}.
                </p>
              ) : null}
              <CertificateExpiryBanner daysLeft={daysLeft} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field
                  label="Arquivo do certificado"
                  htmlFor="nfce-certificate"
                  hint="O arquivo que a contabilidade ou a certificadora entregou. Envie uma única vez: ele fica guardado criptografado."
                >
                  <Dropzone
                    id="nfce-certificate"
                    name="certificate"
                    accept=".pfx,.p12"
                    inputLabel="Arquivo do certificado A1"
                    hint="Arquivo .pfx ou .p12"
                    error={pick?.rejected ? 'Escolha um arquivo .pfx ou .p12.' : undefined}
                    onFiles={(files, rejected) =>
                      setPicked({
                        name: files[0]?.name ?? null,
                        rejected: files.length === 0 && rejected.length > 0,
                        state: certificateState,
                      })
                    }
                  >
                    {pick?.name ?? 'Arraste o arquivo aqui ou clique para escolher'}
                  </Dropzone>
                </Field>
                <Field label="Senha do certificado" htmlFor="nfce-certificate-password">
                  <PasswordInput
                    id="nfce-certificate-password"
                    name="password"
                    autoComplete="off"
                    required
                  />
                </Field>
              </div>
              {!certificateState.ok ? <FieldError>{certificateState.error}</FieldError> : null}
              <div>
                <Button type="submit" variant="outline" pending={certificatePending}>
                  {hasCertificate ? 'Trocar certificado' : 'Enviar certificado'}
                </Button>
              </div>
            </fieldset>
          </form>
          <RegistryStatus
            unitId={unitId}
            check={settings?.registryCheck ?? null}
            canManage={canManage}
          />
        </SettingsBlock>
      </SettingsGroup>

      <SettingsGroup title="NFC-e (cupom fiscal)" action={<NfceStatusBadge settings={settings} />}>
        <SettingsBlock asChild>
          <form action={settingsAction}>
            <input type="hidden" name="unitId" value={unitId} />
            <fieldset disabled={!canManage || settingsPending} className="contents">
              <div className="flex items-center justify-between gap-3">
                <FieldLabel
                  htmlFor="nfce-enabled"
                  info="Você só informa o que é da empresa: CSC e, se vier de outro sistema, o próximo número. A Inscrição Estadual vem da SEFAZ e a tributação, do regime da empresa."
                >
                  Emitir NFC-e nesta unidade
                </FieldLabel>
                <Switch
                  id="nfce-enabled"
                  name="enabled"
                  key={`${settingsSubmission.count}-${String(switches.enabled)}`}
                  defaultChecked={switches.enabled}
                  onCheckedChange={(checked) =>
                    setEnabledView({ count: settingsSubmission.count, enabled: checked })
                  }
                />
              </div>
              <EmissionFields
                enabled={enabled}
                summary="Desligada. Ligue para emitir cupom fiscal nas vendas desta unidade."
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field
                    label="Inscrição Estadual"
                    htmlFor="nfce-ie"
                    hint="Está no cadastro da empresa na SEFAZ; a contabilidade sabe o número."
                  >
                    <Input
                      autoComplete="off"
                      id="nfce-ie"
                      name="stateRegistration"
                      inputMode="numeric"
                      key={settings?.stateRegistration ?? ''}
                      defaultValue={settings?.stateRegistration ?? ''}
                      required={enabled}
                    />
                  </Field>
                  <Field
                    label="Série"
                    htmlFor="nfce-series"
                    hint="Outro sistema ainda emite NFC-e por esta empresa? Use uma série diferente da dele."
                  >
                    <Input
                      autoComplete="off"
                      id="nfce-series"
                      name="series"
                      type="number"
                      min={0}
                      max={999}
                      defaultValue={settings?.series ?? 1}
                      required
                    />
                  </Field>
                  <Field
                    label="Próximo número"
                    htmlFor="nfce-number"
                    hint="Série nova? Deixe 1. Continuando a série de outro sistema, siga de onde ele parou."
                  >
                    <Input
                      autoComplete="off"
                      id="nfce-number"
                      name="nextNumber"
                      type="number"
                      min={1}
                      defaultValue={settings?.nextNumber ?? 1}
                      required
                    />
                  </Field>
                  <Field
                    label="ID do CSC (token)"
                    htmlFor="nfce-csc-id"
                    hint={<CscHint state={state} />}
                  >
                    <Input
                      autoComplete="off"
                      id="nfce-csc-id"
                      name="cscId"
                      defaultValue={settings?.cscId ?? ''}
                    />
                  </Field>
                  <Field
                    label="CSC"
                    htmlFor="nfce-csc"
                    note={settings?.cscId ? 'Deixe em branco para manter o atual.' : undefined}
                  >
                    <PasswordInput
                      id="nfce-csc"
                      name="cscSecret"
                      autoComplete="off"
                      showLabel="Mostrar CSC"
                      hideLabel="Ocultar CSC"
                    />
                  </Field>
                </div>
                <DerivedNfceFields
                  tax={tax}
                  cityIbgeCode={settings?.cityIbgeCode ?? hints.cityIbgeCode ?? ''}
                  required={enabled}
                />
              </EmissionFields>
              {!settingsState.ok ? <FieldError>{settingsState.error}</FieldError> : null}
              <div>
                <Button type="submit" pending={settingsPending}>
                  Salvar
                </Button>
              </div>
            </fieldset>
          </form>
        </SettingsBlock>
      </SettingsGroup>

      {hasCertificate ? (
        <SettingsGroup title="Inutilizar numeração da NFC-e">
          <SettingsBlock asChild>
            <form action={voidAction}>
              <input type="hidden" name="unitId" value={unitId} />
              <fieldset disabled={!canManage || voidPending} className="contents">
                <p className="text-ui text-muted-foreground">
                  Números pulados sem nota emitida precisam ser inutilizados na SEFAZ até o dia 10
                  do mês seguinte.
                </p>
                <TechnicalBlock title="Inutilizar números pulados">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="Série" htmlFor="nfce-void-series">
                      <Input
                        autoComplete="off"
                        id="nfce-void-series"
                        name="series"
                        type="number"
                        min={0}
                        max={999}
                        defaultValue={settings?.series ?? 1}
                        required
                      />
                    </Field>
                    <Field label="Do número" htmlFor="nfce-void-first">
                      <Input
                        autoComplete="off"
                        id="nfce-void-first"
                        name="firstNumber"
                        type="number"
                        min={1}
                        required
                      />
                    </Field>
                    <Field label="Até o número" htmlFor="nfce-void-last">
                      <Input
                        autoComplete="off"
                        id="nfce-void-last"
                        name="lastNumber"
                        type="number"
                        min={1}
                        required
                      />
                    </Field>
                  </div>
                  <Field label="Motivo" htmlFor="nfce-void-reason">
                    <Input
                      autoComplete="off"
                      id="nfce-void-reason"
                      name="reason"
                      minLength={VOID_REASON_MIN}
                      maxLength={VOID_REASON_MAX}
                      required
                    />
                  </Field>
                  {!voidState.ok ? <FieldError>{voidState.error}</FieldError> : null}
                  <div>
                    <Button type="submit" variant="outline" pending={voidPending}>
                      Inutilizar
                    </Button>
                  </div>
                </TechnicalBlock>
              </fieldset>
            </form>
          </SettingsBlock>
        </SettingsGroup>
      ) : null}
    </>
  )
}

function CscHint({ state }: { state: string }) {
  const url = cscGuideUrl(state)
  return (
    <>
      Gerado no portal da SEFAZ do estado, entrando com o certificado digital: procure por
      &quot;CSC&quot; ou &quot;Código de Segurança do Contribuinte&quot;. Vem com o código abaixo.
      {url ? (
        <>
          {' '}
          <a href={url} target="_blank" rel="noreferrer" className="underline">
            Abrir o portal da SEFAZ
          </a>
        </>
      ) : null}
    </>
  )
}

function NfceStatusBadge({ settings }: { settings: NfceSettings | null }) {
  if (!settings?.enabled) return <Badge variant="secondary">Desativada</Badge>
  return (
    <Badge variant={settings.environment === 'production' ? 'success' : 'secondary'}>
      {settings.environment === 'production' ? 'Emitindo' : 'Homologação'}
    </Badge>
  )
}

function RegistryStatus({
  unitId,
  check,
  canManage,
}: {
  unitId: string
  check: NfceRegistryCheck | null
  canManage: boolean
}) {
  const [state, action, pending] = useActionState(
    (_: NfceActionResult, formData: FormData) => checkNfceRegistry(formData),
    IDLE,
  )
  useResultToast(state)
  const checkedOn = registryCheckedOn(check)
  if (!checkedOn) return null
  return (
    <form action={action} className="flex flex-col gap-1">
      <input type="hidden" name="unitId" value={unitId} />
      <div className="text-ui text-muted-foreground flex flex-wrap items-center gap-1">
        <span>Conferido na SEFAZ em {checkedOn}.</span>
        {canManage ? (
          <Button
            type="submit"
            variant="link"
            size="sm"
            className="h-auto p-0"
            pending={pending}
            pendingLabel="Conferindo…"
          >
            Conferir de novo
          </Button>
        ) : null}
      </div>
      {!state.ok ? <FieldError>{state.error}</FieldError> : null}
    </form>
  )
}

function CertificateExpiryBanner({ daysLeft }: { daysLeft: number | null }) {
  if (daysLeft === null || daysLeft > CERTIFICATE_RENEWAL_NOTICE_DAYS) return null
  if (daysLeft < 0) {
    return (
      <Banner tone="destructive" role="group" aria-label="Certificado vencido">
        <BannerTitle>Certificado vencido</BannerTitle>
        <BannerDescription>
          A SEFAZ recusa notas com certificado vencido. Envie o certificado renovado abaixo.
        </BannerDescription>
      </Banner>
    )
  }
  return (
    <Banner tone="warning" role="group" aria-label="Certificado perto de vencer">
      <BannerTitle>
        {daysLeft === 0
          ? 'O certificado vence hoje'
          : `O certificado vence em ${daysLeft} ${daysLeft === 1 ? 'dia' : 'dias'}`}
      </BannerTitle>
      <BannerDescription>
        Renove o certificado A1 com a sua certificadora e envie o novo arquivo abaixo antes do
        vencimento, para não parar a emissão de notas.
      </BannerDescription>
    </Banner>
  )
}
