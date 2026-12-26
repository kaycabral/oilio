'use client'

import { useKeptFormAction } from '@/hooks/use-kept-form-action'

import type { NfceSettings, TaxRegime } from '@/domain'
import { type NfceActionResult, saveNormalRegime } from '@/features/fiscal/adapters/nfce.actions'
import {
  DERIVATION_ERROR_MESSAGE,
  NORMAL_REGIME_LABEL,
  NORMAL_REGIMES,
} from '@/features/fiscal/core/derived-taxation'
import { isSimplesRegime } from '@/features/fiscal/core/fiscal-setup'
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
} from '@cbrl/design'
import { useEffect } from 'react'
import { toast } from 'sonner'

const IDLE: NfceActionResult = { ok: true }

export function NormalRegimeSection({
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
  const { state, pending, formProps } = useKeptFormAction(saveNormalRegime, IDLE)
  useEffect(() => {
    if (state.ok && state.message) toast.success(state.message)
  }, [state])
  useNotifyOnSuccess(state)

  if (!settings || (regime !== null && isSimplesRegime(regime))) return null
  const missing = !settings.normalRegime

  return (
    <SettingsGroup title="Tributação dos produtos">
      <SettingsBlock>
        <form {...formProps} className="flex flex-col gap-3">
          <input type="hidden" name="unitId" value={unitId} />
          <fieldset disabled={!canManage || pending} className="contents">
            <div className="flex flex-col gap-1.5">
              <FieldLabel
                htmlFor="normal-regime"
                info="A Oilio calcula CFOP, CST, ICMS, PIS/COFINS e DIFAL de cada produto na emissão, pelo regime, pelo estado e pelo NCM."
              >
                Regime tributário
              </FieldLabel>
              <Select name="normalRegime" defaultValue={settings.normalRegime ?? undefined}>
                <SelectTrigger id="normal-regime">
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
            {missing ? (
              <p className="text-caption text-destructive" role="alert">
                {`As notas desta unidade não saem até o regime ser informado. ${DERIVATION_ERROR_MESSAGE.normal_regime_required}`}
              </p>
            ) : null}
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
