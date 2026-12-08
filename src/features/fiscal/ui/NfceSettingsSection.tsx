'use client'

import { certificateExpiresSoon, NFCE_CSOSN, type NfceSettings } from '@/domain'
import {
  type NfceActionResult,
  saveNfceSettings,
  uploadNfceCertificate,
} from '@/features/fiscal/adapters/nfce.actions'
import { formatCnpj } from '@cbrl/br/tax-id'
import {
  Badge,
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
import { useActionState, useEffect, useState } from 'react'
import { toast } from 'sonner'

const CSOSN_LABELS: Record<(typeof NFCE_CSOSN)[number], string> = {
  '102': '102 — Tributada sem permissão de crédito',
  '103': '103 — Isenção do ICMS por faixa de receita',
  '300': '300 — Imune',
  '400': '400 — Não tributada',
}

const IDLE: NfceActionResult = { ok: true }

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
  const [settingsState, settingsAction, settingsPending] = useActionState(
    (_: NfceActionResult, formData: FormData) => saveNfceSettings(formData),
    IDLE,
  )
  const [enabled, setEnabled] = useState(settings?.enabled ?? false)
  useResultToast(certificateState)
  useResultToast(settingsState)

  const hasCertificate = settings?.certificateNotAfter != null
  const expiresSoon = certificateExpiresSoon(settings?.certificateNotAfter ?? null, new Date())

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
                {expiresSoon ? ' Renove o certificado: ele vence em breve.' : ''}
              </p>
            ) : (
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
                checked={enabled}
                onCheckedChange={setEnabled}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Ambiente" htmlFor="nfce-environment">
                <Select name="environment" defaultValue={settings?.environment ?? 'homologation'}>
                  <SelectTrigger id="nfce-environment">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="homologation">Homologação (teste, sem valor)</SelectItem>
                    <SelectItem value="production">Produção</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Inscrição Estadual" htmlFor="nfce-ie">
                <Input
                  id="nfce-ie"
                  name="stateRegistration"
                  inputMode="numeric"
                  defaultValue={settings?.stateRegistration ?? ''}
                  required
                />
              </Field>
              <Field label="Código IBGE do município" htmlFor="nfce-city" hint="Manaus: 1302603">
                <Input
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
                <Input id="nfce-csc-id" name="cscId" defaultValue={settings?.cscId ?? ''} />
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
                  id="nfce-cst"
                  name="defaultPisCofinsCst"
                  inputMode="numeric"
                  maxLength={2}
                  defaultValue={settings?.defaultPisCofinsCst ?? '49'}
                  required
                />
              </Field>
            </div>
            {!settingsState.ok ? <FieldError>{settingsState.error}</FieldError> : null}
            <div>
              <Button type="submit" pending={settingsPending}>
                Salvar
              </Button>
            </div>
          </fieldset>
        </form>
      </CardContent>
    </Card>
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
