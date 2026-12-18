'use client'

import { NFCE_CSOSN, NFCE_ICMS_CST, type TaxRegime } from '@/domain'
import {
  isSimplesRegime,
  type ChecklistItem,
  type TaxDefaults,
} from '@/features/fiscal/core/fiscal-setup'
import {
  Field as DsField,
  FieldDescription,
  FieldLabel,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsGroup,
  SettingsItem,
  Switch,
} from '@cbrl/design'
import { Check, Circle } from 'lucide-react'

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

export function NfceAdvancedFields({
  intro,
  tax,
  regime,
  required,
  series,
  cityIbgeCode,
  simplesKey,
  simplesChecked,
}: {
  intro: string
  tax: TaxDefaults
  regime: TaxRegime | null
  required: boolean
  series: number
  cityIbgeCode: string
  simplesKey: string
  simplesChecked: boolean
}) {
  const showSimples = regime === null || isSimplesRegime(regime)
  const showNormal = regime === null || !isSimplesRegime(regime)
  return (
    <>
      <p className="text-ui text-muted-foreground">{intro}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          label="Código IBGE do município"
          htmlFor="nfce-city"
          hint="Preenchido pelo endereço da unidade."
        >
          <Input
            autoComplete="off"
            id="nfce-city"
            name="cityIbgeCode"
            inputMode="numeric"
            maxLength={7}
            defaultValue={cityIbgeCode}
            required={required}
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
            defaultValue={series}
            required={required}
          />
        </Field>
        <Field label="CFOP padrão" htmlFor="nfce-cfop">
          <Input
            autoComplete="off"
            id="nfce-cfop"
            name="defaultCfop"
            inputMode="numeric"
            maxLength={4}
            defaultValue={tax.defaultCfop}
            required={required}
          />
        </Field>
        <Field label="CST de PIS/COFINS" htmlFor="nfce-cst">
          <Input
            autoComplete="off"
            id="nfce-cst"
            name="defaultPisCofinsCst"
            inputMode="numeric"
            maxLength={2}
            defaultValue={tax.defaultPisCofinsCst}
            required={required}
          />
        </Field>
      </div>
      {showSimples ? (
        <>
          <p className="text-ui font-medium">Simples Nacional e MEI</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="CSOSN padrão" htmlFor="nfce-csosn">
              <Select name="defaultCsosn" defaultValue={tax.defaultCsosn}>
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
          </div>
        </>
      ) : (
        <input type="hidden" name="defaultCsosn" value={tax.defaultCsosn} />
      )}
      {showNormal ? (
        <>
          <p className="text-ui font-medium">Regime normal (Lucro Presumido ou Real)</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="CST do ICMS padrão" htmlFor="nfce-icms-cst">
              <Select name="defaultIcmsCst" defaultValue={tax.defaultIcmsCst}>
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
                defaultValue={tax.defaultIcmsRate}
              />
            </Field>
            <Field label="Alíquota do PIS (%)" htmlFor="nfce-pis-rate" hint="Presumido: 0,65">
              <Input
                autoComplete="off"
                id="nfce-pis-rate"
                name="defaultPisRate"
                inputMode="decimal"
                defaultValue={tax.defaultPisRate}
              />
            </Field>
            <Field label="Alíquota da COFINS (%)" htmlFor="nfce-cofins-rate" hint="Presumido: 3">
              <Input
                autoComplete="off"
                id="nfce-cofins-rate"
                name="defaultCofinsRate"
                inputMode="decimal"
                defaultValue={tax.defaultCofinsRate}
              />
            </Field>
          </div>
        </>
      ) : (
        <>
          <input type="hidden" name="defaultIcmsCst" value={tax.defaultIcmsCst} />
          <input type="hidden" name="defaultIcmsRate" value={tax.defaultIcmsRate} />
          <input type="hidden" name="defaultPisRate" value={tax.defaultPisRate} />
          <input type="hidden" name="defaultCofinsRate" value={tax.defaultCofinsRate} />
        </>
      )}
      <p className="text-ui font-medium">Reforma tributária (IBS e CBS)</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="CST do IBS/CBS padrão" htmlFor="nfce-ibs-cst" hint="000: tributação integral">
          <Input
            autoComplete="off"
            id="nfce-ibs-cst"
            name="defaultIbsCbsCst"
            inputMode="numeric"
            maxLength={3}
            defaultValue={tax.defaultIbsCbsCst}
            required={required}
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
            defaultValue={tax.defaultIbsCbsClassification}
            required={required}
          />
        </Field>
      </div>
      <div className="flex items-center justify-between gap-3">
        <FieldLabel
          htmlFor="nfce-simples-ibs-cbs"
          info="Envia o grupo IBS/CBS da reforma tributária nas notas de empresas do Simples Nacional e do MEI. Ligue se a SEFAZ recusar a nota por falta dele (rejeição 1115); a partir de janeiro de 2027 ele passa a ser exigido dessas empresas. Empresas do regime normal sempre enviam o grupo, com a chave ligada ou não."
        >
          Informar IBS e CBS no Simples Nacional e no MEI
        </FieldLabel>
        <Switch
          id="nfce-simples-ibs-cbs"
          name="simplesIbsCbs"
          key={simplesKey}
          defaultChecked={simplesChecked}
        />
      </div>
    </>
  )
}

export function Field({
  label,
  htmlFor,
  hint,
  note,
  children,
}: {
  label: string
  htmlFor: string
  hint?: string
  note?: string
  children: React.ReactNode
}) {
  return (
    <DsField className="gap-1.5">
      <FieldLabel htmlFor={htmlFor} info={hint}>
        {label}
      </FieldLabel>
      {children}
      {note ? <FieldDescription>{note}</FieldDescription> : null}
    </DsField>
  )
}

export function ReadyChecklist({ items }: { items: ChecklistItem[] }) {
  const pending = items.filter((item) => !item.done)
  const done = items.filter((item) => item.done)
  return (
    <SettingsGroup
      title={pending.length === 0 ? 'Pronto para emitir' : 'Para emitir, falta'}
      listLabel="Passos para emitir"
    >
      {pending.map((item) => (
        <SettingsItem
          as="li"
          key={item.key}
          leading={<Circle className="text-muted-foreground size-4" aria-label="Falta" />}
          label={item.label}
          description={item.hint}
        />
      ))}
      {done.map((item) => (
        <SettingsItem
          as="li"
          key={item.key}
          leading={<Check className="text-success size-4" aria-label="Feito" />}
          label={item.label}
        />
      ))}
    </SettingsGroup>
  )
}
