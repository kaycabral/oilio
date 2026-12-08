'use client'

import { formatQuantity } from '@/domain'
import {
  type CatalogEntity,
  type CatalogPlanEntry,
  countChoices,
  defaultBranch,
  type ImportNote,
  linkKey,
  type ReviewAction,
  type ReviewChoice,
  suggestChoices,
} from '@/features/data-import/core/catalog-review'
import { formatBRLFromCents } from '@cbrl/br/money'
import {
  Badge,
  Button,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'
import { useMemo, useState } from 'react'

import type { CatalogApplyState } from '../adapters/data-import.actions'
import type { CatalogPreview } from '../adapters/open-import'

const SECTIONS: readonly { entity: CatalogEntity; title: string }[] = [
  { entity: 'category', title: 'Categorias' },
  { entity: 'service', title: 'Serviços' },
  { entity: 'product', title: 'Produtos' },
]

const NOTES: Record<ImportNote, string> = {
  duration_defaulted: 'Sem duração no Cash Barber: entra com 30 min',
  barcode_to_sku: 'Código de barras fora do padrão: entra como código interno',
  barcode_dropped: 'Código de barras fora do padrão: não entra',
}

const CREATE = 'create'
const SKIP = 'skip'

function toValue(action: ReviewAction): string {
  return action.action === 'link' ? `link:${action.localId}` : action.action
}

function fromValue(value: string): ReviewAction {
  if (value.startsWith('link:')) return { action: 'link', localId: value.slice(5) }
  return value === CREATE ? { action: 'create' } : { action: 'skip' }
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

function detail(entry: CatalogPlanEntry, branchId: string | null): string | null {
  if (entry.entity === 'category') return null
  const price = formatBRLFromCents(entry.priceCents)
  if (entry.entity === 'service') return `${price} · ${entry.durationMinutes} min`
  if (branchId === null) return price
  return `${price} · estoque ${formatQuantity(entry.stockByBranch[branchId] ?? 0)}`
}

function linkOptions(entity: CatalogEntity, preview: CatalogPreview) {
  if (entity === 'category') return preview.existing.categories
  return preview.existing.items.filter((item) => item.kind === entity)
}

function ChoiceSelect({
  entry,
  value,
  options,
  onChange,
}: {
  entry: CatalogPlanEntry
  value: ReviewAction
  options: readonly { id: string; name: string }[]
  onChange: (next: ReviewAction) => void
}) {
  return (
    <Select value={toValue(value)} onValueChange={(next) => onChange(fromValue(next))}>
      <SelectTrigger
        aria-label={`O que fazer com ${entry.name}`}
        className="w-full shrink-0 sm:w-60"
        size="sm"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={CREATE}>Criar novo</SelectItem>
        <SelectItem value={SKIP}>Não importar</SelectItem>
        {options.map((option) => (
          <SelectItem key={option.id} value={`link:${option.id}`}>
            Associar a {option.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function ReviewRow({
  entry,
  choice,
  branchId,
  options,
  onChange,
}: {
  entry: CatalogPlanEntry
  choice: ReviewAction
  branchId: string | null
  options: readonly { id: string; name: string }[]
  onChange: (next: ReviewAction) => void
}) {
  const info = detail(entry, branchId)
  const negative =
    entry.entity === 'product' &&
    branchId !== null &&
    (entry.stockByBranch[branchId] ?? 0) < 0 &&
    choice.action === 'create'
  return (
    <li className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-ui truncate font-medium">{entry.name}</p>
        {info ? <p className="text-ui text-muted-foreground">{info}</p> : null}
        {entry.notes.map((note) => (
          <p key={note} className="text-ui text-muted-foreground">
            {NOTES[note]}
          </p>
        ))}
        {negative ? <Badge variant="warning">Estoque a conferir</Badge> : null}
      </div>
      <ChoiceSelect entry={entry} value={choice} options={options} onChange={onChange} />
    </li>
  )
}

function Section({
  title,
  entries,
  choices,
  branchId,
  options,
  onChange,
}: {
  title: string
  entries: readonly CatalogPlanEntry[]
  choices: ReadonlyMap<string, ReviewAction>
  branchId: string | null
  options: readonly { id: string; name: string }[]
  onChange: (entry: CatalogPlanEntry, next: ReviewAction) => void
}) {
  if (entries.length === 0) return null
  const unmatched = entries.filter(
    (entry) => choices.get(linkKey(entry.entity, entry.externalId))?.action === 'skip',
  )
  return (
    <section className="grid gap-1">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-ui font-medium">
          {title} <span className="text-muted-foreground">({entries.length})</span>
        </h3>
        {unmatched.length > 0 ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => unmatched.forEach((entry) => onChange(entry, { action: 'create' }))}
          >
            Criar os {unmatched.length} sem par
          </Button>
        ) : null}
      </div>
      <ul className="divide-border divide-y">
        {entries.map((entry) => (
          <ReviewRow
            key={entry.externalId}
            entry={entry}
            choice={choices.get(linkKey(entry.entity, entry.externalId)) ?? { action: 'skip' }}
            branchId={branchId}
            options={options}
            onChange={(next) => onChange(entry, next)}
          />
        ))}
      </ul>
    </section>
  )
}

function BranchPicker({
  preview,
  value,
  onChange,
}: {
  preview: CatalogPreview
  value: string | null
  onChange: (next: string) => void
}) {
  if (preview.branches.length <= 1) return null
  return (
    <Field>
      <FieldLabel htmlFor="cb-branch">De qual filial do Cash Barber vem o estoque?</FieldLabel>
      <Select value={value ?? undefined} onValueChange={onChange}>
        <SelectTrigger id="cb-branch">
          <SelectValue placeholder="Escolha a filial" />
        </SelectTrigger>
        <SelectContent>
          {preview.branches.map((branch) => (
            <SelectItem key={branch.id} value={branch.id}>
              {branch.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

function toChoices(
  plan: readonly CatalogPlanEntry[],
  map: ReadonlyMap<string, ReviewAction>,
): ReviewChoice[] {
  return plan.map((entry) => ({
    entity: entry.entity,
    externalId: entry.externalId,
    ...(map.get(linkKey(entry.entity, entry.externalId)) ?? { action: 'skip' as const }),
  }))
}

/** @remarks Reviews a catalog import item by item (create, link to the org's item, or leave out) and picks the branch whose stock comes into the unit. */
export function CatalogReviewStep({
  preview,
  applied,
  applyAction,
  applying,
  onDiscard,
}: {
  preview: CatalogPreview
  applied: CatalogApplyState
  applyAction: (formData: FormData) => void
  applying: boolean
  onDiscard: (formData: FormData) => Promise<void>
}) {
  const initial = useMemo(
    () =>
      new Map(
        suggestChoices(preview.plan, preview.existing).map(({ entity, externalId, ...action }) => [
          linkKey(entity, externalId),
          action,
        ]),
      ),
    [preview],
  )
  const [choices, setChoices] = useState<ReadonlyMap<string, ReviewAction>>(initial)
  const [branchId, setBranchId] = useState<string | null>(() => defaultBranch(preview.branches))
  const list = toChoices(preview.plan, choices)
  const counts = countChoices(list)
  const hasProducts = preview.plan.some((entry) => entry.entity === 'product')
  const needsBranch = hasProducts && branchId === null && preview.branches.length > 1
  const nothingToDo = counts.create + counts.link === 0

  function change(entry: CatalogPlanEntry, next: ReviewAction) {
    setChoices((prev) => new Map(prev).set(linkKey(entry.entity, entry.externalId), next))
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Revise o catálogo antes de importar</DialogTitle>
        <DialogDescription>
          Escolha o que criar, o que associar a um item que você já tem e o que deixar de fora.
          Associar não muda o seu item: nome, preço e categoria continuam os seus.
        </DialogDescription>
      </DialogHeader>
      <BranchPicker preview={preview} value={branchId} onChange={setBranchId} />
      <div className="grid max-h-[50vh] gap-4 overflow-y-auto pr-1">
        {SECTIONS.map((section) => (
          <Section
            key={section.entity}
            title={section.title}
            entries={preview.plan.filter((entry) => entry.entity === section.entity)}
            choices={choices}
            branchId={branchId}
            options={linkOptions(section.entity, preview)}
            onChange={change}
          />
        ))}
      </div>
      <p className="text-ui text-muted-foreground" aria-live="polite">
        {plural(counts.create, 'novo', 'novos')} · {plural(counts.link, 'associado', 'associados')}{' '}
        · {plural(counts.skip, 'fora', 'fora')}
      </p>
      {applied.status === 'error' ? (
        <p className="text-destructive text-ui">{applied.error}</p>
      ) : null}
      <DialogFooter>
        <form action={onDiscard}>
          <input type="hidden" name="importId" value={preview.importId} />
          <Button type="submit" variant="outline">
            Cancelar
          </Button>
        </form>
        <form action={applyAction}>
          <input type="hidden" name="importId" value={preview.importId} />
          <input
            type="hidden"
            name="branchId"
            value={branchId ?? preview.branches[0]?.id ?? 'none'}
          />
          <input type="hidden" name="choices" value={JSON.stringify(list)} />
          <Button
            type="submit"
            disabled={nothingToDo || needsBranch}
            pending={applying}
            pendingLabel="Importando…"
          >
            Importar
          </Button>
        </form>
      </DialogFooter>
    </>
  )
}

export function CatalogAppliedStep({
  applied,
  onClose,
}: {
  applied: Extract<CatalogApplyState, { status: 'applied' }>
  onClose: () => void
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Catálogo importado</DialogTitle>
        <DialogDescription>
          {plural(applied.created, 'item novo', 'itens novos')} ·{' '}
          {plural(applied.linked, 'associado', 'associados')}
        </DialogDescription>
      </DialogHeader>
      {applied.overQuota > 0 ? (
        <p className="text-ui text-muted-foreground">
          {plural(applied.overQuota, 'item ficou', 'itens ficaram')} de fora pelo limite do Grátis.
          No Pro, importe de novo para trazer o restante.
        </p>
      ) : null}
      <DialogFooter>
        <Button type="button" onClick={onClose}>
          Fechar
        </Button>
      </DialogFooter>
    </>
  )
}
