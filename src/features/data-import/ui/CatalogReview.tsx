'use client'

import {
  type CatalogEntity,
  type CatalogPlanEntry,
  defaultBranch,
  importEverything,
} from '@/features/data-import/core/catalog-review'
import {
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
import { useState } from 'react'

import type { CatalogApplyState } from '../adapters/data-import.actions'
import type { CatalogPreview } from '../adapters/open-import'

const SECTIONS: readonly { entity: CatalogEntity; one: string; many: string }[] = [
  { entity: 'category', one: 'categoria', many: 'categorias' },
  { entity: 'service', one: 'serviço', many: 'serviços' },
  { entity: 'product', one: 'produto', many: 'produtos' },
]

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`
}

function countOf(plan: readonly CatalogPlanEntry[], entity: CatalogEntity): number {
  return plan.filter((entry) => entry.entity === entity).length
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

/** @remarks Confirms a catalog import: everything read comes in as new items, with only the branch whose stock comes into the unit to pick when there are several. */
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
  const [branchId, setBranchId] = useState<string | null>(() => defaultBranch(preview.branches))
  const hasProducts = preview.plan.some((entry) => entry.entity === 'product')
  const needsBranch = hasProducts && branchId === null && preview.branches.length > 1
  const counts = SECTIONS.map((s) => ({ ...s, n: countOf(preview.plan, s.entity) })).filter(
    (s) => s.n > 0,
  )

  return (
    <>
      <DialogHeader>
        <DialogTitle>Importar o catálogo do Cash Barber</DialogTitle>
        <DialogDescription>
          Tudo entra como item novo nesta unidade. Depois é só ajustar ou apagar no catálogo.
        </DialogDescription>
      </DialogHeader>
      <BranchPicker preview={preview} value={branchId} onChange={setBranchId} />
      <ul className="text-ui grid gap-1">
        {counts.map((s) => (
          <li key={s.entity}>{plural(s.n, s.one, s.many)}</li>
        ))}
      </ul>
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
          <input
            type="hidden"
            name="choices"
            value={JSON.stringify(importEverything(preview.plan))}
          />
          <Button
            type="submit"
            disabled={counts.length === 0 || needsBranch}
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
}: {
  applied: Extract<CatalogApplyState, { status: 'applied' }>
}) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Catálogo importado</DialogTitle>
        <DialogDescription>{plural(applied.created, 'item novo', 'itens novos')}</DialogDescription>
      </DialogHeader>
      {applied.overQuota > 0 ? (
        <p className="text-ui text-muted-foreground">
          {plural(applied.overQuota, 'item ficou', 'itens ficaram')} de fora pelo limite do Grátis.
          No Pro, importe de novo para trazer o restante.
        </p>
      ) : null}
      {applied.pendingNcm > 0 ? (
        <p className="text-ui text-muted-foreground">
          {plural(applied.pendingNcm, 'produto entrou inativo', 'produtos entraram inativos')}, sem
          NCM. Informe o NCM para vender: abra o produto no catálogo e ative.
        </p>
      ) : null}
    </>
  )
}
