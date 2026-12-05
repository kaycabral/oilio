'use client'

import { ORDER_COVERAGES, type OrderItem } from '@/domain'
import { attributionLabel } from '@/features/orders/core/order-detail-format'
import type { DraftItem } from '@/features/orders/core/order-draft'
import type { OrgMember } from '@/shared/org/membership'
import { formatBRLFromCents } from '@cbrl/br/money'
import {
  Badge,
  Button,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'
import { Package, Scissors, Trash2 } from 'lucide-react'

function commissionText(commission: NonNullable<OrderItem['commission']>): string {
  return commission.kind === 'percentage'
    ? `${commission.value}%`
    : formatBRLFromCents(commission.value)
}

function itemMeta(
  item: DraftItem,
  ctx: {
    editable: boolean
    covered: boolean
    chargedApart: boolean
    pendingCoverage: boolean
    roleLabel: string
    attributed: OrgMember | undefined
  },
): string[] {
  const parts = [`${item.quantity} × ${formatBRLFromCents(item.unitPriceCents)}`]
  if (!ctx.editable) parts.push(`${ctx.roleLabel}: ${ctx.attributed?.name ?? '—'}`)
  if (item.commission && !ctx.covered) parts.push(`comissão ${commissionText(item.commission)}`)
  if (ctx.chargedApart) parts.push('cobrado à parte do plano')
  if (ctx.pendingCoverage) parts.push('plano verificado ao salvar')
  return parts
}

export function OrderItemRow({
  item,
  members,
  memberByUserId,
  editable,
  subscriptionCoverage,
  onRemove,
  onChange,
}: {
  item: DraftItem
  members: OrgMember[]
  memberByUserId: Record<string, OrgMember>
  editable: boolean
  subscriptionCoverage: { remaining: number | null } | null
  onRemove: () => void
  onChange: (patch: Partial<DraftItem>) => void
}) {
  const lineTotal = item.quantity * item.unitPriceCents
  const attributed = memberByUserId[item.attributedUserId]
  const covered = item.coverage === 'subscription'
  const canCover =
    subscriptionCoverage !== null &&
    (subscriptionCoverage.remaining === null || subscriptionCoverage.remaining > 0 || covered)
  const showCoverage = editable && subscriptionCoverage !== null && item.persistedId !== null
  const pendingCoverage = subscriptionCoverage !== null && item.persistedId === null
  const chargedApart =
    subscriptionCoverage !== null && item.kind === 'service' && !covered && !pendingCoverage
  const isService = item.kind === 'service'
  const KindIcon = isService ? Scissors : Package
  const roleLabel = attributionLabel(item.kind)

  const meta = itemMeta(item, {
    editable,
    covered,
    chargedApart,
    pendingCoverage,
    roleLabel,
    attributed,
  })

  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex items-start gap-3">
        <span className="bg-muted text-muted-foreground mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md">
          <KindIcon className="size-4" aria-hidden="true" />
          <span className="sr-only">{isService ? 'Serviço' : 'Produto'}</span>
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-ui truncate font-medium">{item.name}</span>
            {covered ? <Badge variant="success">Consumo do plano</Badge> : null}
          </div>
          <p className="text-muted-foreground mt-0.5 text-xs">{meta.join(' · ')}</p>
        </div>
        <span className="text-ui shrink-0 font-semibold tabular-nums">
          {covered ? (
            <span className="text-muted-foreground font-normal">Plano</span>
          ) : (
            formatBRLFromCents(lineTotal)
          )}
        </span>
        {editable ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="-my-1 shrink-0"
            onClick={onRemove}
            aria-label={`Remover ${item.name}`}
            title="Remover item"
          >
            <Trash2 aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      {editable ? (
        <div className="flex flex-wrap items-center gap-2 pl-11">
          <Select
            value={item.attributedUserId}
            onValueChange={(attributedUserId) => onChange({ attributedUserId })}
          >
            <SelectTrigger id={`attribution-${item.key}`} size="sm" aria-label={roleLabel}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {members.map((m) => (
                <SelectItem key={m.userId} value={m.userId}>
                  {m.name}
                </SelectItem>
              ))}
              {attributed && !members.some((m) => m.userId === attributed.userId) ? (
                <SelectItem value={attributed.userId}>{attributed.name} (inativo)</SelectItem>
              ) : null}
            </SelectContent>
          </Select>
          {showCoverage ? (
            <>
              <Label htmlFor={`coverage-${item.key}`} className="sr-only">
                Cobertura do item
              </Label>
              <Select
                value={item.coverage ?? 'sale'}
                onValueChange={(value) => {
                  const coverage = ORDER_COVERAGES.find((c) => c === value)
                  if (coverage) onChange({ coverage })
                }}
              >
                <SelectTrigger id={`coverage-${item.key}`} size="sm">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sale">Venda</SelectItem>
                  <SelectItem value="subscription" disabled={!canCover}>
                    Consumo do plano
                  </SelectItem>
                </SelectContent>
              </Select>
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}
