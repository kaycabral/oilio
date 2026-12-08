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
  RadioCard,
  RadioCardGroup,
  SettingsEmpty,
  SettingsGroup,
  SettingsItem,
  Spinner,
} from '@cbrl/design'
import { useActionState, useEffect, useState } from 'react'

import {
  applyCatalogImport,
  applyDataImport,
  type CatalogApplyState,
  discardDataImport,
  type ImportApplyState,
  type ImportStartState,
  readDataImport,
  startCashBarberImport,
} from '../adapters/data-import.actions'
import type { AppliedImport } from '../adapters/list-applied-imports'
import type {
  CustomerImportSummary,
  ImportEntity,
  ImportFailure,
  OpenImport,
} from '../adapters/open-import'
import { CatalogAppliedStep, CatalogReviewStep } from './CatalogReview'

const DATE = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
const POLL_MS = 2000

const WHAT: Record<ImportEntity, string> = { customers: 'seus clientes', catalog: 'seu catálogo' }

function failureText(failure: ImportFailure, entity: ImportEntity): string {
  if (failure === 'session_expired')
    return 'O Cash Barber encerrou a sessão antes de terminarmos. Entre de novo para continuar.'
  if (failure === 'expired') return 'A leitura demorou demais e foi cancelada. Tente de novo.'
  return `Não conseguimos ler ${WHAT[entity]} do Cash Barber agora. Tente de novo em alguns minutos.`
}

type ReadingImport = Extract<OpenImport, { status: 'reading' }>
type PreviewImport = Extract<OpenImport, { status: 'preview'; entity: 'customers' }>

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
  if (count === 0) return 'Nenhum cabe no Grátis'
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

function useImportJob(initial: OpenImport | null) {
  const [job, setJob] = useState<OpenImport | null>(initial)
  const readingId = job?.status === 'reading' ? job.importId : null
  useEffect(() => {
    if (!readingId) return
    let cancelled = false
    const timer = setInterval(() => {
      void readDataImport(readingId).then((next) => {
        if (!cancelled) setJob(next)
      })
    }, POLL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [readingId])
  return [job, setJob] as const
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

function readingLabel(job: ReadingImport): string {
  if (job.entity === 'catalog') return 'Lendo categorias, serviços, produtos e estoque…'
  if (!job.total) return 'Lendo a lista de clientes…'
  return `Buscando os endereços: ${job.done} de ${job.total} ${job.total === 1 ? 'lote' : 'lotes'}`
}

function ReadingStep({ job, onClose }: { job: ReadingImport; onClose: () => void }) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Lendo {WHAT[job.entity]}</DialogTitle>
        <DialogDescription>
          Isso roda em segundo plano. Pode fechar: quando terminar, a revisão fica esperando aqui.
        </DialogDescription>
      </DialogHeader>
      <p className="text-ui text-muted-foreground flex items-center gap-2" aria-live="polite">
        <Spinner />
        {readingLabel(job)}
      </p>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Fechar
        </Button>
      </DialogFooter>
    </>
  )
}

function FailedStep({
  failure,
  entity,
  onRetry,
  onClose,
}: {
  failure: ImportFailure
  entity: ImportEntity
  onRetry: () => void
  onClose: () => void
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Não deu para importar</DialogTitle>
        <DialogDescription>{failureText(failure, entity)}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Fechar
        </Button>
        <Button type="button" onClick={onRetry}>
          Tentar de novo
        </Button>
      </DialogFooter>
    </>
  )
}

function AppliedStep({
  applied,
  onClose,
  onUpgrade,
}: {
  applied: Extract<ImportApplyState, { status: 'applied' }>
  onClose: () => void
  onUpgrade: (left: number) => void
}) {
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
        <QuotaBanner left={applied.overQuota} onUpgrade={() => onUpgrade(applied.overQuota)} />
      ) : null}
      <DialogFooter>
        <Button type="button" onClick={onClose}>
          Fechar
        </Button>
      </DialogFooter>
    </>
  )
}

function PreviewStep({
  preview,
  applied,
  applyAction,
  applying,
  onClose,
  onUpgrade,
}: {
  preview: PreviewImport
  applied: ImportApplyState
  applyAction: (formData: FormData) => void
  applying: boolean
  onClose: () => void
  onUpgrade: (left: number, importId?: string) => void
}) {
  const { summary } = preview
  const nothingToDo = summary.create + summary.fill + summary.link === 0
  return (
    <>
      <DialogHeader>
        <DialogTitle>Revise antes de importar</DialogTitle>
        <DialogDescription>
          Encontramos {plural(summary.total, 'cliente', 'clientes')} no Cash Barber.
        </DialogDescription>
      </DialogHeader>
      <SummaryList summary={summary} />
      {summary.overQuota > 0 ? (
        <QuotaBanner
          left={summary.overQuota}
          onUpgrade={() => onUpgrade(summary.overQuota, preview.importId)}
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
            {summary.overQuota > 0 ? importFitLabel(summary.create) : 'Importar'}
          </Button>
        </form>
      </DialogFooter>
    </>
  )
}

function CashBarberDialog({
  initial,
  onClose,
}: {
  initial: OpenImport | null
  onClose: () => void
}) {
  const toUpgrade = useCustomerUpgrade(onClose)
  const [job, setJob] = useImportJob(initial)
  const [start, startAction, starting] = useActionState<ImportStartState, FormData>(
    async (prev, formData) => {
      const next = await startCashBarberImport(prev, formData)
      if (next.status === 'started') {
        setJob({
          status: 'reading',
          entity: next.entity,
          importId: next.importId,
          done: 0,
          total: null,
        })
      }
      return next
    },
    { status: 'idle' },
  )
  const [applied, applyAction, applying] = useActionState<ImportApplyState, FormData>(
    applyDataImport,
    { status: 'idle' },
  )
  const [catalogApplied, catalogApplyAction, catalogApplying] = useActionState<
    CatalogApplyState,
    FormData
  >(applyCatalogImport, { status: 'idle' })
  const [entity, setEntity] = useState<ImportEntity>('customers')

  if (applied.status === 'applied') {
    return <AppliedStep applied={applied} onClose={onClose} onUpgrade={toUpgrade} />
  }
  if (catalogApplied.status === 'applied') {
    return <CatalogAppliedStep applied={catalogApplied} onClose={onClose} />
  }
  if (job?.status === 'reading') return <ReadingStep job={job} onClose={onClose} />
  if (job?.status === 'failed') {
    return (
      <FailedStep
        failure={job.failure}
        entity={job.entity}
        onRetry={() => setJob(null)}
        onClose={onClose}
      />
    )
  }
  if (job?.status === 'preview' && job.entity === 'catalog') {
    return (
      <CatalogReviewStep
        preview={job}
        applied={catalogApplied}
        applyAction={catalogApplyAction}
        applying={catalogApplying}
        onDiscard={async (formData) => {
          await discardDataImport(formData)
          onClose()
        }}
      />
    )
  }
  if (job?.status === 'preview') {
    return (
      <PreviewStep
        preview={job}
        applied={applied}
        applyAction={applyAction}
        applying={applying}
        onClose={onClose}
        onUpgrade={toUpgrade}
      />
    )
  }

  return (
    <form action={startAction} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>Importar do Cash Barber</DialogTitle>
        <DialogDescription>
          Entre com sua conta do Cash Barber. A senha serve só para entrar e não fica guardada.
        </DialogDescription>
      </DialogHeader>
      <RadioCardGroup
        name="entity"
        aria-label="O que importar"
        value={entity}
        onValueChange={(next) => setEntity(next === 'catalog' ? 'catalog' : 'customers')}
      >
        <RadioCard
          value="customers"
          title="Clientes"
          description="Nome, WhatsApp, e-mail, CPF e endereço."
        />
        <RadioCard
          value="catalog"
          title="Catálogo"
          description="Categorias, serviços e produtos, com o estoque, nesta unidade."
        />
      </RadioCardGroup>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="cb-email">E-mail</FieldLabel>
          <Input
            id="cb-email"
            name="email"
            type="email"
            autoComplete="off"
            defaultValue={start.status === 'error' ? start.email : undefined}
            required
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="cb-password">Senha</FieldLabel>
          <Input id="cb-password" name="password" type="password" autoComplete="off" required />
        </Field>
      </FieldGroup>
      {start.status === 'error' ? <p className="text-destructive text-ui">{start.error}</p> : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" pending={starting} pendingLabel="Entrando…">
          Continuar
        </Button>
      </DialogFooter>
    </form>
  )
}

type ImportSource = {
  key: AppliedImport['source']
  label: string
  Flow: (props: { initial: OpenImport | null; onClose: () => void }) => React.JSX.Element
}

const SOURCES: readonly ImportSource[] = [
  { key: 'cashbarber', label: 'Cash Barber', Flow: CashBarberDialog },
]

function sourceLabel(key: AppliedImport['source']): string {
  return SOURCES.find((source) => source.key === key)?.label ?? key
}

function openLabel(open: OpenImport): { description: string; action: string } {
  if (open.status === 'reading')
    return { description: `Lendo ${WHAT[open.entity]}…`, action: 'Acompanhar' }
  if (open.status === 'preview') return { description: 'Pronta para revisar.', action: 'Revisar' }
  return { description: 'Não deu certo.', action: 'Ver' }
}

export function ImportPanel({
  history,
  open = null,
  onChanged,
}: {
  history: AppliedImport[]
  open?: OpenImport | null
  onChanged?: () => void
}) {
  const [active, setActive] = useState<ImportSource | null>(null)
  function close() {
    setActive(null)
    onChanged?.()
  }
  const pending = open ? openLabel(open) : null
  return (
    <>
      <SettingsGroup title="Importar de outro sistema">
        {SOURCES.map((source) => (
          <SettingsItem
            key={source.key}
            label={source.label}
            description={pending?.description ?? 'Traga seus clientes e seu catálogo.'}
          >
            <Button type="button" size="sm" variant="outline" onClick={() => setActive(source)}>
              {pending?.action ?? 'Importar'}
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
              label={`${sourceLabel(item.source)} · ${item.entity === 'catalog' ? 'Catálogo' : 'Clientes'} · ${DATE.format(new Date(item.appliedAt))}`}
              description={`${plural(item.created, 'novo', 'novos')} · ${plural(item.filled + item.linked, 'já cadastrado', 'já cadastrados')}`}
            />
          ))
        )}
      </SettingsGroup>

      <Dialog open={active !== null} onOpenChange={(next) => (next ? undefined : close())}>
        <DialogContent>
          {active ? <active.Flow initial={open} onClose={close} /> : null}
        </DialogContent>
      </Dialog>
    </>
  )
}
