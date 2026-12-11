'use client'

import type { NfseSettings } from '@/domain'
import { type NfseActionResult, saveNfseSettings } from '@/features/fiscal/adapters/nfse.actions'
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

const SPECIAL_REGIMES: { value: string; label: string }[] = [
  { value: '0', label: 'Nenhum' },
  { value: '1', label: 'Ato cooperado' },
  { value: '2', label: 'Estimativa' },
  { value: '3', label: 'Microempresa municipal' },
  { value: '4', label: 'Notário ou registrador' },
  { value: '5', label: 'Profissional autônomo' },
  { value: '6', label: 'Sociedade de profissionais' },
  { value: '9', label: 'Outros' },
]

const IDLE: NfseActionResult = { ok: true }

export function NfseSettingsSection({
  unitId,
  settings,
  canManage,
}: {
  unitId: string
  settings: NfseSettings | null
  canManage: boolean
}) {
  const [state, action, pending] = useActionState(
    (_: NfseActionResult, formData: FormData) => saveNfseSettings(formData),
    IDLE,
  )
  const [enabled, setEnabled] = useState(settings?.enabled ?? false)
  const [ibsCbs, setIbsCbs] = useState(settings?.ibsCbs ?? false)
  useEffect(() => {
    if (state.ok && state.message) toast.success(state.message)
  }, [state])

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-body">Nota fiscal de serviço (NFS-e)</CardTitle>
        {settings?.enabled ? (
          <Badge variant={settings.environment === 'production' ? 'success' : 'secondary'}>
            {settings.environment === 'production' ? 'Emitindo' : 'Produção restrita'}
          </Badge>
        ) : (
          <Badge variant="secondary">Desativada</Badge>
        )}
      </CardHeader>
      <CardContent>
        <form action={action} className="flex flex-col gap-3">
          <input type="hidden" name="unitId" value={unitId} />
          <fieldset disabled={!canManage || pending} className="contents">
            <p className="text-ui text-muted-foreground">
              Emitida pelo Padrão Nacional, com o mesmo certificado A1 da NFC-e.
            </p>
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="nfse-enabled">Emitir NFS-e nesta unidade</Label>
              <Switch
                id="nfse-enabled"
                name="enabled"
                checked={enabled}
                onCheckedChange={setEnabled}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Ambiente" htmlFor="nfse-environment">
                <Select name="environment" defaultValue={settings?.environment ?? 'homologation'}>
                  <SelectTrigger id="nfse-environment">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="homologation">Produção restrita (teste)</SelectItem>
                    <SelectItem value="production">Produção</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Inscrição Municipal" htmlFor="nfse-im" hint="Se o município exigir">
                <Input
                  autoComplete="off"
                  id="nfse-im"
                  name="municipalRegistration"
                  defaultValue={settings?.municipalRegistration ?? ''}
                />
              </Field>
              <Field label="Código IBGE do município" htmlFor="nfse-city" hint="Manaus: 1302603">
                <Input
                  autoComplete="off"
                  id="nfse-city"
                  name="cityIbgeCode"
                  inputMode="numeric"
                  maxLength={7}
                  defaultValue={settings?.cityIbgeCode ?? ''}
                  required
                />
              </Field>
              <Field label="Série da DPS" htmlFor="nfse-series">
                <Input
                  autoComplete="off"
                  id="nfse-series"
                  name="series"
                  type="number"
                  min={1}
                  max={99999}
                  defaultValue={settings?.series ?? 1}
                  required
                />
              </Field>
              <Field
                label="Próximo número da DPS"
                htmlFor="nfse-number"
                hint="Continue de onde o sistema anterior parou."
              >
                <Input
                  autoComplete="off"
                  id="nfse-number"
                  name="nextNumber"
                  type="number"
                  min={1}
                  defaultValue={settings?.nextNumber ?? 1}
                  required
                />
              </Field>
              <Field
                label="Código de tributação nacional padrão"
                htmlFor="nfse-code"
                hint="cTribNac, 6 dígitos"
              >
                <Input
                  autoComplete="off"
                  id="nfse-code"
                  name="defaultNationalCode"
                  inputMode="numeric"
                  maxLength={8}
                  defaultValue={settings?.defaultNationalCode ?? ''}
                />
              </Field>
              <Field label="Código NBS padrão" htmlFor="nfse-nbs" hint="9 dígitos, opcional">
                <Input
                  autoComplete="off"
                  id="nfse-nbs"
                  name="defaultNbs"
                  inputMode="numeric"
                  maxLength={12}
                  defaultValue={settings?.defaultNbs ?? ''}
                />
              </Field>
              <Field label="Alíquota do ISS (%)" htmlFor="nfse-iss" hint="De 2 a 5%">
                <Input
                  autoComplete="off"
                  id="nfse-iss"
                  name="issRate"
                  inputMode="decimal"
                  defaultValue={settings?.issRate ?? 0}
                />
              </Field>
              <Field
                label="Alíquota do Simples Nacional (%)"
                htmlFor="nfse-simples"
                hint="Obrigatória para ME e EPP do Simples"
              >
                <Input
                  autoComplete="off"
                  id="nfse-simples"
                  name="simplesTaxRate"
                  inputMode="decimal"
                  defaultValue={settings?.simplesTaxRate ?? ''}
                />
              </Field>
              <Field label="Regime especial" htmlFor="nfse-regime">
                <Select name="specialRegime" defaultValue={String(settings?.specialRegime ?? 0)}>
                  <SelectTrigger id="nfse-regime">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SPECIAL_REGIMES.map((regime) => (
                      <SelectItem key={regime.value} value={regime.value}>
                        {regime.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="nfse-ibs-cbs">Informar IBS e CBS (reforma tributária)</Label>
              <Switch
                id="nfse-ibs-cbs"
                name="ibsCbs"
                checked={ibsCbs}
                onCheckedChange={setIbsCbs}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Indicador da operação" htmlFor="nfse-op" hint="cIndOp">
                <Input
                  autoComplete="off"
                  id="nfse-op"
                  name="operationCode"
                  inputMode="numeric"
                  maxLength={6}
                  defaultValue={settings?.operationCode ?? '100301'}
                  required
                />
              </Field>
              <Field label="CST do IBS/CBS" htmlFor="nfse-ibs-cst">
                <Input
                  autoComplete="off"
                  id="nfse-ibs-cst"
                  name="defaultIbsCbsCst"
                  inputMode="numeric"
                  maxLength={3}
                  defaultValue={settings?.defaultIbsCbsCst ?? '000'}
                  required
                />
              </Field>
              <Field label="Classificação tributária" htmlFor="nfse-ibs-class">
                <Input
                  autoComplete="off"
                  id="nfse-ibs-class"
                  name="defaultIbsCbsClassification"
                  inputMode="numeric"
                  maxLength={6}
                  defaultValue={settings?.defaultIbsCbsClassification ?? '000001'}
                  required
                />
              </Field>
            </div>
            {!state.ok ? <FieldError>{state.error}</FieldError> : null}
            <div>
              <Button type="submit" pending={pending}>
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
