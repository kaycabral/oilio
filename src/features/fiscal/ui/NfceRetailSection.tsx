'use client'

import type { NfceSettings } from '@/domain'
import {
  type NfceActionResult,
  saveNfceRetailSettings,
} from '@/features/fiscal/adapters/nfce.actions'
import {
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
  const [state, action, pending] = useActionState(
    (_: NfceActionResult, formData: FormData) => saveNfceRetailSettings(formData),
    IDLE,
  )
  const [offline, setOffline] = useState(settings?.offlineContingency ?? false)
  useEffect(() => {
    if (state.ok && state.message) toast.success(state.message)
  }, [state])

  if (!settings) return null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-body">NFC-e no varejo</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={action} className="flex flex-col gap-3">
          <input type="hidden" name="unitId" value={unitId} />
          <fieldset disabled={!canManage || pending} className="contents">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="nfce-buyer-threshold">Exigir CPF a partir de (R$)</Label>
                <Input
                  autoComplete="off"
                  id="nfce-buyer-threshold"
                  name="buyerIdThreshold"
                  inputMode="decimal"
                  defaultValue={threshold(settings.buyerIdThresholdCents)}
                  required
                />
                <p className="text-caption text-muted-foreground">
                  Confira o limite do seu estado.
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="nfce-scale-code">Código na etiqueta da balança</Label>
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
                <Label htmlFor="nfce-scale-value">A etiqueta traz</Label>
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
              <Label htmlFor="nfce-offline">
                Emitir em contingência offline quando a SEFAZ não responder (exige o CSC)
              </Label>
              <Switch
                id="nfce-offline"
                name="offlineContingency"
                checked={offline}
                onCheckedChange={setOffline}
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
      </CardContent>
    </Card>
  )
}
