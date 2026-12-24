'use client'

import { useKeptFormAction } from '@/hooks/use-kept-form-action'

import type { NfceSettings } from '@/domain'
import {
  type NfceActionResult,
  saveNfceRetailSettings,
} from '@/features/fiscal/adapters/nfce.actions'
import { useNotifyOnSuccess } from '@/features/fiscal/ui/fiscal-changed'
import {
  Button,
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
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

const IDLE: NfceActionResult = { ok: true }

function threshold(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2 })
}

export function NfceRetailSection({
  unitId,
  settings,
  canManage,
}: {
  unitId: string
  settings: NfceSettings | null
  canManage: boolean
}) {
  const { state, pending, formProps } = useKeptFormAction(saveNfceRetailSettings, IDLE)
  const [offline, setOffline] = useState(settings?.offlineContingency ?? false)
  const [autoIssue, setAutoIssue] = useState(settings?.autoIssue ?? false)
  useEffect(() => {
    if (state.ok && state.message) toast.success(state.message)
  }, [state])
  useNotifyOnSuccess(state)

  if (!settings) return null

  return (
    <SettingsGroup title="NFC-e no varejo">
      <SettingsBlock>
        <form {...formProps} className="flex flex-col gap-3">
          <input type="hidden" name="unitId" value={unitId} />
          <fieldset disabled={!canManage || pending} className="contents">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <FieldLabel
                  htmlFor="nfce-buyer-threshold"
                  info="Acima deste valor a nota pede o CPF do cliente. Confira o limite do seu estado."
                >
                  Exigir CPF a partir de (R$)
                </FieldLabel>
                <Input
                  autoComplete="off"
                  id="nfce-buyer-threshold"
                  name="buyerIdThreshold"
                  inputMode="decimal"
                  defaultValue={threshold(settings.buyerIdThresholdCents)}
                  required
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <FieldLabel htmlFor="nfce-scale-code">Código na etiqueta da balança</FieldLabel>
                <Select name="scaleCodeLength" defaultValue={String(settings.scaleCodeLength)}>
                  <SelectTrigger id="nfce-scale-code">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="4">4 dígitos</SelectItem>
                    <SelectItem value="5">5 dígitos</SelectItem>
                    <SelectItem value="6">6 dígitos</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-1.5">
                <FieldLabel htmlFor="nfce-scale-value">A etiqueta traz</FieldLabel>
                <Select name="scaleValue" defaultValue={settings.scaleValue}>
                  <SelectTrigger id="nfce-scale-value">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="price">O preço</SelectItem>
                    <SelectItem value="weight">O peso</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3">
              <FieldLabel
                htmlFor="nfce-offline"
                info="Quando a SEFAZ não responder, a nota sai em contingência offline e é enviada depois. Exige o CSC."
              >
                Emitir offline quando a SEFAZ não responder
              </FieldLabel>
              <Switch
                id="nfce-offline"
                name="offlineContingency"
                checked={offline}
                onCheckedChange={setOffline}
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <FieldLabel
                htmlFor="nfce-auto-issue"
                info="Para quem emite nota em toda venda: no Caixa, finalizar a venda já emite a NFC-e, sem perguntar nada ao operador."
              >
                Emitir a NFC-e ao finalizar a venda no Caixa
              </FieldLabel>
              <Switch
                id="nfce-auto-issue"
                name="autoIssue"
                checked={autoIssue}
                onCheckedChange={setAutoIssue}
              />
            </div>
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
