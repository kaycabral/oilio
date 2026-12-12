'use client'

import type { NfeSettings } from '@/domain'
import {
  type NfeActionResult,
  saveNfeSettings,
  setNfeContingency,
  voidNfeNumbers,
} from '@/features/fiscal/adapters/nfe.actions'
import { VOID_REASON_MAX, VOID_REASON_MIN } from '@/features/fiscal/core/nfce-form'
import { NFE_CONTINGENCY_REASON_MAX, NFE_REASON_MIN } from '@/features/fiscal/core/nfe-form'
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
import Link from 'next/link'
import { useActionState, useEffect } from 'react'
import { toast } from 'sonner'

const IDLE: NfeActionResult = { ok: true }

function useResultToast(state: NfeActionResult) {
  useEffect(() => {
    if (state.ok && state.message) toast.success(state.message)
  }, [state])
}

function useNfeForm(action: (formData: FormData) => Promise<NfeActionResult>) {
  const [state, run, pending] = useActionState(
    (_: NfeActionResult, formData: FormData) => action(formData),
    IDLE,
  )
  useResultToast(state)
  return { state, run, pending }
}

export function NfeSettingsSection({
  unitId,
  settings,
  canManage,
}: {
  unitId: string
  settings: NfeSettings | null
  canManage: boolean
}) {
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-body">Nota fiscal de produto (NF-e)</CardTitle>
        <StatusBadge settings={settings} />
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <p className="text-ui text-muted-foreground">
          Para vender a empresas ou para fora do estado. Usa o certificado, a Inscrição Estadual e
          os padrões de tributação da NFC-e. Destinatários e alíquotas do DIFAL ficam em{' '}
          <Link href="/fiscal" className="underline">
            Cadastros fiscais
          </Link>
          .
        </p>
        <SettingsForm unitId={unitId} settings={settings} canManage={canManage} />
        {settings ? (
          <>
            <ContingencyForm unitId={unitId} settings={settings} canManage={canManage} />
            <VoidForm unitId={unitId} settings={settings} canManage={canManage} />
          </>
        ) : null}
      </CardContent>
    </Card>
  )
}

function StatusBadge({ settings }: { settings: NfeSettings | null }) {
  if (!settings?.enabled) return <Badge variant="secondary">Desativada</Badge>
  if (settings.contingency) return <Badge variant="destructive">Contingência SVC</Badge>
  return (
    <Badge variant={settings.environment === 'production' ? 'success' : 'secondary'}>
      {settings.environment === 'production' ? 'Emitindo' : 'Homologação'}
    </Badge>
  )
}

type FormProps = { unitId: string; settings: NfeSettings | null; canManage: boolean }

function SettingsForm({ unitId, settings, canManage }: FormProps) {
  const { state, run, pending } = useNfeForm(saveNfeSettings)
  return (
    <form action={run} className="flex flex-col gap-3">
      <input type="hidden" name="unitId" value={unitId} />
      <fieldset disabled={!canManage || pending} className="contents">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="nfe-enabled">Emitir NF-e nesta unidade</Label>
          <Switch
            id="nfe-enabled"
            name="enabled"
            key={String(settings?.enabled ?? false)}
            defaultChecked={settings?.enabled ?? false}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Ambiente" htmlFor="nfe-environment">
            <Select name="environment" defaultValue={settings?.environment ?? 'homologation'}>
              <SelectTrigger id="nfe-environment">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="homologation">Homologação (teste, sem valor)</SelectItem>
                <SelectItem value="production">Produção</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Série" htmlFor="nfe-series">
            <Input
              autoComplete="off"
              id="nfe-series"
              name="series"
              type="number"
              min={0}
              max={889}
              defaultValue={settings?.series ?? 1}
              required
            />
          </Field>
          <Field label="Próximo número" htmlFor="nfe-number">
            <Input
              autoComplete="off"
              id="nfe-number"
              name="nextNumber"
              type="number"
              min={1}
              defaultValue={settings?.nextNumber ?? 1}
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
  )
}

function ContingencyForm({ unitId, settings, canManage }: FormProps & { settings: NfeSettings }) {
  const { state, run, pending } = useNfeForm(setNfeContingency)
  const active = settings.contingency !== null
  return (
    <form action={run} className="flex flex-col gap-3">
      <input type="hidden" name="unitId" value={unitId} />
      <fieldset disabled={!canManage || pending} className="contents">
        <p className="text-ui font-medium">Contingência (SVC)</p>
        <p className="text-ui text-muted-foreground">
          {active
            ? `Ativa desde ${new Date(settings.contingencySince ?? '').toLocaleString('pt-BR')}: ${settings.contingencyReason ?? ''}`
            : 'Quando a SEFAZ do estado estiver fora do ar, as NF-e saem pelo ambiente de contingência nacional.'}
        </p>
        {active ? (
          <input type="hidden" name="type" value="off" />
        ) : (
          <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
            <Field label="Ambiente" htmlFor="nfe-contingency-type">
              <Select name="type" defaultValue="svc-an">
                <SelectTrigger id="nfe-contingency-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="svc-an">SVC-AN</SelectItem>
                  <SelectItem value="svc-rs">SVC-RS</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Motivo" htmlFor="nfe-contingency-reason">
              <Input
                autoComplete="off"
                id="nfe-contingency-reason"
                name="reason"
                minLength={NFE_REASON_MIN}
                maxLength={NFE_CONTINGENCY_REASON_MAX}
                required
              />
            </Field>
          </div>
        )}
        {!state.ok ? <FieldError>{state.error}</FieldError> : null}
        <div>
          <Button type="submit" variant="outline" pending={pending}>
            {active ? 'Desligar contingência' : 'Ativar contingência'}
          </Button>
        </div>
      </fieldset>
    </form>
  )
}

function VoidForm({ unitId, settings, canManage }: FormProps & { settings: NfeSettings }) {
  const { state, run, pending } = useNfeForm(voidNfeNumbers)
  return (
    <form action={run} className="flex flex-col gap-3">
      <input type="hidden" name="unitId" value={unitId} />
      <fieldset disabled={!canManage || pending} className="contents">
        <p className="text-ui font-medium">Inutilizar numeração da NF-e</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Série" htmlFor="nfe-void-series">
            <Input
              autoComplete="off"
              id="nfe-void-series"
              name="series"
              type="number"
              min={0}
              max={889}
              defaultValue={settings.series}
              required
            />
          </Field>
          <Field label="Do número" htmlFor="nfe-void-first">
            <Input
              autoComplete="off"
              id="nfe-void-first"
              name="firstNumber"
              type="number"
              min={1}
              required
            />
          </Field>
          <Field label="Até o número" htmlFor="nfe-void-last">
            <Input
              autoComplete="off"
              id="nfe-void-last"
              name="lastNumber"
              type="number"
              min={1}
              required
            />
          </Field>
        </div>
        <Field label="Motivo" htmlFor="nfe-void-reason">
          <Input
            autoComplete="off"
            id="nfe-void-reason"
            name="reason"
            minLength={VOID_REASON_MIN}
            maxLength={VOID_REASON_MAX}
            required
          />
        </Field>
        {!state.ok ? <FieldError>{state.error}</FieldError> : null}
        <div>
          <Button type="submit" variant="outline" pending={pending}>
            Inutilizar
          </Button>
        </div>
      </fieldset>
    </form>
  )
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string
  htmlFor: string
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  )
}
