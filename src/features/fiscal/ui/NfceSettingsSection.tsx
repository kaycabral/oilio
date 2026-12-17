'use client'

import { CERTIFICATE_RENEWAL_NOTICE_DAYS, certificateDaysLeft, type NfceSettings } from '@/domain'
import type { FiscalSetupHints } from '@/features/fiscal/adapters/load-fiscal-setup'
import {
  checkNfceRegistry,
  saveNfceSettings,
  uploadNfceCertificate,
  voidNfceNumbers,
  type NfceActionResult,
} from '@/features/fiscal/adapters/nfce.actions'
import { nfceChecklist, nfceFormDefaults } from '@/features/fiscal/core/fiscal-setup'
import { VOID_REASON_MAX, VOID_REASON_MIN } from '@/features/fiscal/core/nfce-form'
import { Field, NfceAdvancedFields, ReadyChecklist } from '@/features/fiscal/ui/NfceAdvancedFields'
import { formatCnpj } from '@cbrl/br/tax-id'
import {
  Badge,
  Banner,
  BannerDescription,
  BannerTitle,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  FieldError,
  Input,
  Label,
  Switch,
} from '@cbrl/design'
import { useActionState, useEffect, useState } from 'react'
import { toast } from 'sonner'

const IDLE: NfceActionResult = { ok: true }

type SettingsSubmission = {
  result: NfceActionResult
  submitted: { enabled: boolean; simplesIbsCbs: boolean } | null
  count: number
}

function useResultToast(state: NfceActionResult) {
  useEffect(() => {
    if (state.ok && state.message) toast.success(state.message)
  }, [state])
}

export function NfceSettingsSection({
  unitId,
  settings,
  hints,
  canManage,
}: {
  unitId: string
  settings: NfceSettings | null
  hints: FiscalSetupHints
  canManage: boolean
}) {
  const [advancedOpen, setAdvancedOpen] = useState(!(settings?.cityIbgeCode ?? hints.cityIbgeCode))
  const { tax, intro: advancedIntro } = nfceFormDefaults(
    settings,
    hints.regime,
    hints.internalIcmsRate,
  )
  const [certificateState, certificateAction, certificatePending] = useActionState(
    (_: NfceActionResult, formData: FormData) => uploadNfceCertificate(formData),
    IDLE,
  )
  const [settingsSubmission, settingsAction, settingsPending] = useActionState(
    async (previous: SettingsSubmission, formData: FormData): Promise<SettingsSubmission> => ({
      result: await saveNfceSettings(formData),
      submitted: {
        enabled: formData.get('enabled') === 'on',
        simplesIbsCbs: formData.get('simplesIbsCbs') === 'on',
      },
      count: previous.count + 1,
    }),
    { result: IDLE, submitted: null, count: 0 },
  )
  const settingsState = settingsSubmission.result
  const switches = settingsSubmission.submitted ?? {
    enabled: settings?.enabled ?? false,
    simplesIbsCbs: settings?.simplesIbsCbs ?? tax.simplesIbsCbs,
  }
  const [voidState, voidAction, voidPending] = useActionState(
    (_: NfceActionResult, formData: FormData) => voidNfceNumbers(formData),
    IDLE,
  )
  useResultToast(certificateState)
  useResultToast(settingsState)
  useResultToast(voidState)

  const hasCertificate = settings?.certificateNotAfter != null
  const daysLeft = certificateDaysLeft(settings?.certificateNotAfter ?? null, new Date())

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-body">Nota fiscal (NFC-e)</CardTitle>
        {settings?.enabled ? (
          <Badge variant={settings.environment === 'production' ? 'success' : 'secondary'}>
            {settings.environment === 'production' ? 'Emitindo' : 'Homologação'}
          </Badge>
        ) : (
          <Badge variant="secondary">Desativada</Badge>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <ReadyChecklist items={nfceChecklist(settings, new Date(), hints.regime)} />
        <RegistryCheckForm unitId={unitId} canManage={canManage} hasCertificate={hasCertificate} />
        <form action={certificateAction} className="flex flex-col gap-3">
          <input type="hidden" name="unitId" value={unitId} />
          <fieldset disabled={!canManage || certificatePending} className="contents">
            <p className="text-ui font-medium">Certificado digital A1</p>
            {hasCertificate ? (
              <p className="text-ui text-muted-foreground">
                CNPJ {formatCnpj(settings.certificateCnpj ?? '')}, válido até{' '}
                {new Date(settings.certificateNotAfter ?? '').toLocaleDateString('pt-BR')}.
              </p>
            ) : null}
            <CertificateExpiryBanner daysLeft={daysLeft} />
            {hasCertificate ? null : (
              <p className="text-ui text-muted-foreground">
                Envie o arquivo .pfx e a senha uma única vez. Ele fica guardado criptografado.
              </p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="nfce-certificate">Arquivo (.pfx)</Label>
                <Input
                  id="nfce-certificate"
                  name="certificate"
                  type="file"
                  accept=".pfx,.p12"
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="nfce-certificate-password">Senha do certificado</Label>
                <Input
                  id="nfce-certificate-password"
                  name="password"
                  type="password"
                  autoComplete="off"
                  required
                />
              </div>
            </div>
            {!certificateState.ok ? <FieldError>{certificateState.error}</FieldError> : null}
            <div>
              <Button type="submit" variant="outline" pending={certificatePending}>
                {hasCertificate ? 'Trocar certificado' : 'Enviar certificado'}
              </Button>
            </div>
          </fieldset>
        </form>

        <form action={settingsAction} className="flex flex-col gap-3">
          <input type="hidden" name="unitId" value={unitId} />
          <fieldset disabled={!canManage || settingsPending} className="contents">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="nfce-enabled">Emitir NFC-e nesta unidade</Label>
              <Switch
                id="nfce-enabled"
                name="enabled"
                key={`${settingsSubmission.count}-${String(switches.enabled)}`}
                defaultChecked={switches.enabled}
              />
            </div>
            <p className="text-ui text-muted-foreground">
              Você só informa o que é da empresa: Inscrição Estadual, CSC e, se vier de outro
              sistema, o próximo número. O resto já vem preenchido.
            </p>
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
                  required
                />
              </Field>
              <Field
                label="Próximo número"
                htmlFor="nfce-number"
                hint="Nunca emitiu NFC-e? Deixe 1. Vindo de outro sistema, continue de onde ele parou."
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
                hint="Gerado no portal da SEFAZ do estado, com o certificado. Vem com o código abaixo."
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
                hint={settings?.cscId ? 'Deixe em branco para manter o atual.' : undefined}
              >
                <Input id="nfce-csc" name="cscSecret" type="password" autoComplete="off" />
              </Field>
            </div>
            <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
              <CollapsibleTrigger asChild>
                <Button type="button" variant="ghost">
                  {advancedOpen ? 'Ocultar avançado' : 'Avançado: tributação e códigos'}
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent forceMount className="flex flex-col gap-3 pt-3">
                <NfceAdvancedFields
                  intro={advancedIntro}
                  tax={tax}
                  series={settings?.series ?? 1}
                  cityIbgeCode={settings?.cityIbgeCode ?? hints.cityIbgeCode ?? ''}
                  simplesKey={`${settingsSubmission.count}-${String(switches.simplesIbsCbs)}`}
                  simplesChecked={switches.simplesIbsCbs}
                />
              </CollapsibleContent>
            </Collapsible>
            {!settingsState.ok ? <FieldError>{settingsState.error}</FieldError> : null}
            <div>
              <Button type="submit" pending={settingsPending}>
                Salvar
              </Button>
            </div>
          </fieldset>
        </form>

        {hasCertificate ? (
          <form action={voidAction} className="flex flex-col gap-3">
            <input type="hidden" name="unitId" value={unitId} />
            <fieldset disabled={!canManage || voidPending} className="contents">
              <p className="text-ui font-medium">Inutilizar numeração</p>
              <p className="text-ui text-muted-foreground">
                Números pulados sem nota emitida precisam ser inutilizados na SEFAZ até o dia 10 do
                mês seguinte.
              </p>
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
            </fieldset>
          </form>
        ) : null}
      </CardContent>
    </Card>
  )
}

function RegistryCheckForm({
  unitId,
  canManage,
  hasCertificate,
}: {
  unitId: string
  canManage: boolean
  hasCertificate: boolean
}) {
  const [state, action, pending] = useActionState(
    (_: NfceActionResult, formData: FormData) => checkNfceRegistry(formData),
    IDLE,
  )
  useResultToast(state)
  if (!hasCertificate) return null
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="unitId" value={unitId} />
      <fieldset disabled={!canManage || pending} className="contents">
        <p className="text-ui text-muted-foreground">
          Busca a Inscrição Estadual, a situação e o regime da empresa no cadastro da SEFAZ do
          estado, com o certificado.
        </p>
        {!state.ok ? <FieldError>{state.error}</FieldError> : null}
        <div>
          <Button type="submit" variant="outline" pending={pending}>
            Conferir na SEFAZ
          </Button>
        </div>
      </fieldset>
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
