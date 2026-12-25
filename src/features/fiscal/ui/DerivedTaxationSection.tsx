'use client'

import { useKeptFormAction } from '@/hooks/use-kept-form-action'

import type { NfceSettings, TaxRegime } from '@/domain'
import { type NfceActionResult, saveDerivedTaxation } from '@/features/fiscal/adapters/nfce.actions'
import { NORMAL_REGIME_LABEL, NORMAL_REGIMES } from '@/features/fiscal/core/derived-taxation'
import { isSimplesRegime, REGIME_LABEL } from '@/features/fiscal/core/fiscal-setup'
import { useNotifyOnSuccess } from '@/features/fiscal/ui/fiscal-changed'
import {
  Button,
  FieldError,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SettingsBlock,
  SettingsGroup,
  Switch,
} from '@cbrl/design'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

const IDLE: NfceActionResult = { ok: true }

export function DerivedTaxationSection({
  unitId,
  settings,
  regime,
  canManage,
}: {
  unitId: string
  settings: NfceSettings | null
  regime: TaxRegime | null
  canManage: boolean
}) {
  const { state, pending, formProps } = useKeptFormAction(saveDerivedTaxation, IDLE)
  const [enabled, setEnabled] = useState(settings?.derivedTaxation ?? false)
  useEffect(() => {
    if (state.ok && state.message) toast.success(state.message)
  }, [state])
  useNotifyOnSuccess(state)

  if (!settings) return null
  const simples = regime !== null && isSimplesRegime(regime)

  return (
    <SettingsGroup title="Tributação dos produtos">
      <SettingsBlock>
        <form {...formProps} className="flex flex-col gap-3">
          <input type="hidden" name="unitId" value={unitId} />
          <fieldset disabled={!canManage || pending} className="contents">
            <div className="flex items-center justify-between gap-3">
              <FieldLabel
                htmlFor="derived-taxation"
                info="Ligado, a Oilio calcula CFOP, CST/CSOSN, ICMS, PIS/COFINS e DIFAL de cada produto na emissão, pelo regime, pelo estado e pelo NCM. Desligado, a nota usa a tributação cadastrada nos produtos."
              >
                Calcular a tributação dos produtos na emissão
              </FieldLabel>
              <Switch
                id="derived-taxation"
                name="derivedTaxation"
                checked={enabled}
                onCheckedChange={setEnabled}
              />
            </div>
            {simples && regime !== null ? (
              <p className="text-caption text-muted-foreground">
                {`Regime: ${REGIME_LABEL[regime]}, pelos dados públicos do CNPJ.`}
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                <FieldLabel htmlFor="derived-taxation-regime">Regime tributário</FieldLabel>
                <Select name="normalRegime" defaultValue={settings.normalRegime ?? undefined}>
                  <SelectTrigger id="derived-taxation-regime">
                    <SelectValue placeholder="Lucro Presumido ou Lucro Real" />
                  </SelectTrigger>
                  <SelectContent>
                    {NORMAL_REGIMES.map((value) => (
                      <SelectItem key={value} value={value}>
                        {NORMAL_REGIME_LABEL[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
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
