'use client'

import { useUpgradeDialog } from '@/features/billing/ui/UpgradeDialog'
import { useOrg } from '@/shared/org/org-context'
import {
  Banner,
  BannerDescription,
  BannerTitle,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldGroup,
  FieldLabel,
  Input,
  SettingsEmpty,
  SettingsGroup,
  SettingsItem,
} from '@cbrl/design'
import { useActionState, useState } from 'react'

import {
  applyDataImport,
  discardDataImport,
  type ImportApplyState,
  type ImportPreviewState,
  previewCashBarberImport,
} from '../adapters/data-import.actions'
import type { AppliedImport } from '../adapters/list-applied-imports'
import type { CustomerImportSummary } from '../core/customer-import-plan'

const DATE = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

function SummaryList({ summary }: { summary: CustomerImportSummary }) {
  const skipped = Object.values(summary.skipped).reduce((a, b) => a + b, 0)
  return (
    <ul className="text-ui space-y-1">
      <li>{plural(summary.create, 'novo', 'novos')}</li>
      <li>{plural(summary.fill + summary.link, 'já cadastrado', 'já cadastrados')}</li>
      {skipped > 0 ? (
        <li className="text-muted-foreground">{plural(skipped, 'ignorado', 'ignorados')}</li>
      ) : null}
    </ul>
  )
}

function importFitLabel(count: number): string {
  return count === 1 ? 'Importar o que cabe' : `Importar os ${count} que cabem`
}

function useCustomerUpgrade(onClose: () => void): (left: number, importId?: string) => void {
  const upgrade = useUpgradeDialog()
  return (left, importId) => {
    if (importId) {
      const form = new FormData()
      form.set('importId', importId)
      void discardDataImport(form)
    }
    onClose()
    upgrade({
      quota: 'customers',
      detail: `${plural(left, 'cliente ficou', 'clientes ficaram')} de fora porque o Grátis tem limite de clientes. No Pro, você importa todos de uma vez: assine e importe de novo.`,
    })
  }
}

function QuotaBanner({ left, onUpgrade }: { left: number; onUpgrade: () => void }) {
  const { freeLimits } = useOrg()
  const limit = freeLimits?.customers
  return (
    <Banner
      tone="info"
      action={
        <Button type="button" size="sm" onClick={onUpgrade}>
          Assinar o Pro e importar todos
        </Button>
      }
    >
      <BannerTitle>{plural(left, 'cliente não cabe', 'clientes não cabem')} no Grátis</BannerTitle>
      <BannerDescription>
        {limit === undefined
          ? 'O Grátis tem limite de clientes.'
          : `O Grátis comporta até ${plural(limit, 'cliente', 'clientes')}.`}{' '}
        Trazemos os primeiros que couberem.
      </BannerDescription>
    </Banner>
  )
}

function CashBarberDialog({ onClose }: { onClose: () => void }) {
  const toUpgrade = useCustomerUpgrade(onClose)
  const [preview, previewAction, previewing] = useActionState<ImportPreviewState, FormData>(
    previewCashBarberImport,
    { status: 'idle' },
  )
  const [applied, applyAction, applying] = useActionState<ImportApplyState, FormData>(
    applyDataImport,
    { status: 'idle' },
  )

  if (applied.status === 'applied') {
    return (
      <>
        <DialogHeader>
          <DialogTitle>Importação concluída</DialogTitle>
          <DialogDescription>
            {plural(applied.created, 'novo', 'novos')} ·{' '}
            {plural(applied.filled + applied.linked, 'já cadastrado', 'já cadastrados')}
          </DialogDescription>
        </DialogHeader>
        {applied.overQuota > 0 ? (
          <QuotaBanner left={applied.overQuota} onUpgrade={() => toUpgrade(applied.overQuota)} />
        ) : null}
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            Fechar
          </Button>
        </DialogFooter>
      </>
    )
  }

  if (preview.status === 'preview') {
    const nothingToDo = preview.summary.create + preview.summary.fill + preview.summary.link === 0
    return (
      <>
        <DialogHeader>
          <DialogTitle>Revise antes de importar</DialogTitle>
          <DialogDescription>
            Encontramos {plural(preview.summary.total, 'cliente', 'clientes')} no Cash Barber.
          </DialogDescription>
        </DialogHeader>
        <SummaryList summary={preview.summary} />
        {preview.summary.overQuota > 0 ? (
          <QuotaBanner
            left={preview.summary.overQuota}
            onUpgrade={() => toUpgrade(preview.summary.overQuota, preview.importId)}
          />
        ) : null}
        {applied.status === 'error' ? (
          <p className="text-destructive text-ui">{applied.error}</p>
        ) : null}
        <DialogFooter>
          <form
            action={async (formData) => {
              await discardDataImport(formData)
              onClose()
            }}
          >
            <input type="hidden" name="importId" value={preview.importId} />
            <Button type="submit" variant="outline">
              Cancelar
            </Button>
          </form>
          <form action={applyAction}>
            <input type="hidden" name="importId" value={preview.importId} />
            <Button
              type="submit"
              disabled={nothingToDo}
              pending={applying}
              pendingLabel="Importando…"
            >
              {preview.summary.overQuota > 0 ? importFitLabel(preview.summary.create) : 'Importar'}
            </Button>
          </form>
        </DialogFooter>
      </>
    )
  }

  return (
    <form action={previewAction} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Importar do Cash Barber</DialogTitle>
        <DialogDescription>Entre com sua conta do Cash Barber.</DialogDescription>
      </DialogHeader>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="cb-email">E-mail</FieldLabel>
          <Input
            id="cb-email"
            name="email"
            type="email"
            autoComplete="off"
            defaultValue={preview.status === 'error' ? preview.email : undefined}
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="cb-password">Senha</FieldLabel>
          <Input id="cb-password" name="password" type="password" autoComplete="off" required />
        </Field>
      </FieldGroup>
      {preview.status === 'error' ? (
        <p className="text-destructive text-ui">{preview.error}</p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" pending={previewing} pendingLabel="Lendo seus clientes…">
          Continuar
        </Button>
      </DialogFooter>
    </form>
  )
}

type ImportSource = {
  key: AppliedImport['source']
  label: string
  Flow: (props: { onClose: () => void }) => React.JSX.Element
}

const SOURCES: readonly ImportSource[] = [
  { key: 'cashbarber', label: 'Cash Barber', Flow: CashBarberDialog },
]

function sourceLabel(key: AppliedImport['source']): string {
  return SOURCES.find((source) => source.key === key)?.label ?? key
}

export function ImportPanel({
  history,
  onChanged,
}: {
  history: AppliedImport[]
  onChanged?: () => void
}) {
  const [active, setActive] = useState<ImportSource | null>(null)
  function close() {
    setActive(null)
    onChanged?.()
  }
  return (
    <>
      <SettingsGroup title="Importar de outro sistema">
        {SOURCES.map((source) => (
          <SettingsItem key={source.key} label={source.label} description="Traga seus clientes.">
            <Button type="button" size="sm" variant="outline" onClick={() => setActive(source)}>
              Importar
            </Button>
          </SettingsItem>
        ))}
      </SettingsGroup>

      <SettingsGroup title="Importações anteriores">
        {history.length === 0 ? (
          <SettingsEmpty>Nenhuma importação ainda.</SettingsEmpty>
        ) : (
          history.map((item) => (
            <SettingsItem
              key={item.id}
              label={`${sourceLabel(item.source)} · ${DATE.format(new Date(item.appliedAt))}`}
              description={`${plural(item.created, 'novo', 'novos')} · ${plural(item.filled + item.linked, 'já cadastrado', 'já cadastrados')}`}
            />
          ))
        )}
      </SettingsGroup>

      <Dialog open={active !== null} onOpenChange={(open) => (open ? undefined : setActive(null))}>
        <DialogContent>{active ? <active.Flow onClose={close} /> : null}</DialogContent>
      </Dialog>
    </>
  )
}
