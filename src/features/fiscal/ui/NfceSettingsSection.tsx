'use client'

import {
  CERTIFICATE_RENEWAL_NOTICE_DAYS,
  certificateDaysLeft,
  NFCE_CSOSN,
  NFCE_ICMS_CST,
  type NfceSettings,
} from '@/domain'
import {
  type NfceActionResult,
  saveNfceSettings,
  uploadNfceCertificate,
  voidNfceNumbers,
} from '@/features/fiscal/adapters/nfce.actions'
import { VOID_REASON_MAX, VOID_REASON_MIN } from '@/features/fiscal/core/nfce-form'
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
  FieldError,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@cbrl/design'
import { useActionState, useEffect } from 'react'
import { toast } from 'sonner'

const CSOSN_LABELS: Record<(typeof NFCE_CSOSN)[number], string> = {
  '101': '101 — Tributada com permissão de crédito',
  '102': '102 — Tributada sem permissão de crédito',
  '103': '103 — Isenção do ICMS por faixa de receita',
  '300': '300 — Imune',
  '400': '400 — Não tributada',
  '500': '500 — ICMS cobrado antes por substituição tributária',
  '900': '900 — Outros',
}

const ICMS_CST_LABELS: Record<(typeof NFCE_ICMS_CST)[number], string> = {
  '00': '00 — Tributada integralmente',
  '20': '20 — Com redução de base de cálculo',
  '40': '40 — Isenta',
  '41': '41 — Não tributada',
  '50': '50 — Suspensão',
  '60': '60 — ICMS cobrado antes por substituição tributária',
  '90': '90 — Outros',
}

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
  canManage,
}: {
  unitId: string
  settings: NfceSettings | null
  canManage: boolean
}) {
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
    simplesIbsCbs: settings?.simplesIbsCbs ?? false,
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
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Inscrição Estadual" htmlFor="nfce-ie">
                <Input
                  autoComplete="off"
                  id="nfce-ie"
                  name="stateRegistration"
                  inputMode="numeric"
                  defaultValue={settings?.stateRegistration ?? ''}
                  required
                />
              </Field>
              <Field label="Código IBGE do município" htmlFor="nfce-city" hint="Manaus: 1302603">
                <Input
                  autoComplete="off"
                  id="nfce-city"
                  name="cityIbgeCode"
                  inputMode="numeric"
                  maxLength={7}
                  defaultValue={settings?.cityIbgeCode ?? ''}
                  required
                />
              </Field>
              <Field label="Série" htmlFor="nfce-series">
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
                hint="Continue de onde o sistema anterior parou."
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
                hint="Gerado no portal da SEFAZ."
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
              <Field label="CFOP padrão" htmlFor="nfce-cfop">
                <Input
                  autoComplete="off"
                  id="nfce-cfop"
                  name="defaultCfop"
                  inputMode="numeric"
                  maxLength={4}
                  defaultValue={settings?.defaultCfop ?? '5102'}
                  required
                />
              </Field>
              <Field label="CSOSN padrão" htmlFor="nfce-csosn">
                <Select name="defaultCsosn" defaultValue={settings?.defaultCsosn ?? '102'}>
                  <SelectTrigger id="nfce-csosn">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NFCE_CSOSN.map((code) => (
                      <SelectItem key={code} value={code}>
                        {CSOSN_LABELS[code]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="CST de PIS/COFINS" htmlFor="nfce-cst">
                <Input
                  autoComplete="off"
                  id="nfce-cst"
                  name="defaultPisCofinsCst"
                  inputMode="numeric"
                  maxLength={2}
                  defaultValue={settings?.defaultPisCofinsCst ?? '49'}
                  required
                />
              </Field>
            </div>
            <p className="text-ui font-medium">Regime normal (Lucro Presumido ou Real)</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="CST do ICMS padrão" htmlFor="nfce-icms-cst">
                <Select name="defaultIcmsCst" defaultValue={settings?.defaultIcmsCst ?? '00'}>
                  <SelectTrigger id="nfce-icms-cst">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NFCE_ICMS_CST.map((code) => (
                      <SelectItem key={code} value={code}>
                        {ICMS_CST_LABELS[code]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Alíquota do ICMS (%)" htmlFor="nfce-icms-rate">
                <Input
                  autoComplete="off"
                  id="nfce-icms-rate"
                  name="defaultIcmsRate"
                  inputMode="decimal"
                  defaultValue={settings?.defaultIcmsRate ?? 0}
                />
              </Field>
              <Field label="Alíquota do PIS (%)" htmlFor="nfce-pis-rate" hint="Presumido: 0,65">
                <Input
                  autoComplete="off"
                  id="nfce-pis-rate"
                  name="defaultPisRate"
                  inputMode="decimal"
                  defaultValue={settings?.defaultPisRate ?? 0}
                />
              </Field>
              <Field label="Alíquota da COFINS (%)" htmlFor="nfce-cofins-rate" hint="Presumido: 3">
                <Input
                  autoComplete="off"
                  id="nfce-cofins-rate"
                  name="defaultCofinsRate"
                  inputMode="decimal"
                  defaultValue={settings?.defaultCofinsRate ?? 0}
                />
              </Field>
            </div>
            <p className="text-ui font-medium">Reforma tributária (IBS e CBS)</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field
                label="CST do IBS/CBS padrão"
                htmlFor="nfce-ibs-cst"
                hint="000: tributação integral"
              >
                <Input
                  autoComplete="off"
                  id="nfce-ibs-cst"
                  name="defaultIbsCbsCst"
                  inputMode="numeric"
                  maxLength={3}
                  defaultValue={settings?.defaultIbsCbsCst ?? '000'}
                  required
                />
              </Field>
              <Field
                label="Classificação tributária padrão"
                htmlFor="nfce-ibs-class"
                hint="cClassTrib, 6 dígitos"
              >
                <Input
                  autoComplete="off"
                  id="nfce-ibs-class"
                  name="defaultIbsCbsClassification"
                  inputMode="numeric"
                  maxLength={6}
                  defaultValue={settings?.defaultIbsCbsClassification ?? '000001'}
                  required
                />
              </Field>
            </div>
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="nfce-simples-ibs-cbs">
                Informar IBS e CBS no Simples Nacional e no MEI
              </Label>
              <Switch
                id="nfce-simples-ibs-cbs"
                name="simplesIbsCbs"
                key={`${settingsSubmission.count}-${String(switches.simplesIbsCbs)}`}
                defaultChecked={switches.simplesIbsCbs}
              />
            </div>
            <p className="text-ui text-muted-foreground">
              Envia o grupo IBS/CBS da reforma tributária nas notas de empresas do Simples Nacional
              e do MEI. Ligue se a SEFAZ recusar a nota por falta dele (rejeição 1115); a partir de
              janeiro de 2027 ele passa a ser exigido dessas empresas. Empresas do regime normal
              sempre enviam o grupo, com a chave ligada ou não.
            </p>{' '}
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

function Field({
  label,
  htmlFor,
  hint,
  children,
}: {
  label: string
  htmlFor: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? <p className="text-caption text-muted-foreground">{hint}</p> : null}
    </div>
  )
}
