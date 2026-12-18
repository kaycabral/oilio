'use client'

import type { NfseSettings } from '@/domain'
import { type NfseActionResult, saveNfseSettings } from '@/features/fiscal/adapters/nfse.actions'
import { EmissionFields, TechnicalBlock } from '@/features/fiscal/ui/disclosure'
import { useNotifyOnSuccess } from '@/features/fiscal/ui/fiscal-changed'
import {
  Badge,
  Button,
  Field as DsField,
  FieldError,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsBlock,
  SettingsGroup,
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
  suggestedCityIbgeCode,
  canManage,
}: {
  unitId: string
  settings: NfseSettings | null
  suggestedCityIbgeCode: string | null
  canManage: boolean
}) {
  const [state, action, pending] = useActionState(
    (_: NfseActionResult, formData: FormData) => saveNfseSettings(formData),
    IDLE,
  )
  useEffect(() => {
    if (state.ok && state.message) toast.success(state.message)
  }, [state])
  useNotifyOnSuccess(state)
  const [enabled, setEnabled] = useState(settings?.enabled ?? false)
  const cityIbgeCode = settings?.cityIbgeCode ?? suggestedCityIbgeCode ?? ''

  return (
    <SettingsGroup
      title="NFS-e (nota de serviço)"
      action={
        settings?.enabled ? (
          <Badge variant={settings.environment === 'production' ? 'success' : 'secondary'}>
            {settings.environment === 'production' ? 'Emitindo' : 'Produção restrita'}
          </Badge>
        ) : (
          <Badge variant="secondary">Desativada</Badge>
        )
      }
    >
      <SettingsBlock>
        <form action={action} className="flex flex-col gap-3">
          <input type="hidden" name="unitId" value={unitId} />
          <fieldset disabled={!canManage || pending} className="contents">
            <div className="flex items-center justify-between gap-3">
              <FieldLabel
                htmlFor="nfse-enabled"
                info="Emitida pelo Padrão Nacional, com o mesmo certificado A1 da NFC-e."
              >
                Emitir NFS-e nesta unidade
              </FieldLabel>
              <Switch
                id="nfse-enabled"
                name="enabled"
                key={String(settings?.enabled ?? false)}
                defaultChecked={settings?.enabled ?? false}
                onCheckedChange={setEnabled}
              />
            </div>
            <EmissionFields
              enabled={enabled}
              summary="Desligada. Ligue para emitir nota de serviço pelo Padrão Nacional."
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Inscrição Municipal" htmlFor="nfse-im" hint="Se o município exigir">
                  <Input
                    autoComplete="off"
                    id="nfse-im"
                    name="municipalRegistration"
                    defaultValue={settings?.municipalRegistration ?? ''}
                  />
                </Field>
                {cityIbgeCode ? (
                  <input type="hidden" name="cityIbgeCode" value={cityIbgeCode} />
                ) : (
                  <Field
                    label="Código IBGE do município"
                    htmlFor="nfse-city"
                    hint="Não achamos o município pelo endereço da unidade. São 7 dígitos."
                  >
                    <Input
                      autoComplete="off"
                      id="nfse-city"
                      name="cityIbgeCode"
                      inputMode="numeric"
                      maxLength={7}
                      required={enabled}
                    />
                  </Field>
                )}
                <input type="hidden" name="series" value={settings?.series ?? 1} />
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
              </div>
              <TechnicalBlock title="Tributação e códigos do serviço">
                <div className="grid gap-3 sm:grid-cols-2">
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
                    <Select
                      name="specialRegime"
                      defaultValue={String(settings?.specialRegime ?? 0)}
                    >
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
                {settings?.ibsCbs ? <input type="hidden" name="ibsCbs" value="on" /> : null}
                <input
                  type="hidden"
                  name="operationCode"
                  value={settings?.operationCode ?? '100301'}
                />
                <input
                  type="hidden"
                  name="defaultIbsCbsCst"
                  value={settings?.defaultIbsCbsCst ?? '000'}
                />
                <input
                  type="hidden"
                  name="defaultIbsCbsClassification"
                  value={settings?.defaultIbsCbsClassification ?? '000001'}
                />
              </TechnicalBlock>
            </EmissionFields>
            {!state.ok ? <FieldError>{state.error}</FieldError> : null}
            <div>
              <Button type="submit" pending={pending}>
                Salvar
              </Button>
            </div>
          </fieldset>
        </form>
      </SettingsBlock>
    </SettingsGroup>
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
    <DsField className="gap-1.5">
      <FieldLabel htmlFor={htmlFor} info={hint}>
        {label}
      </FieldLabel>
      {children}
    </DsField>
  )
}
