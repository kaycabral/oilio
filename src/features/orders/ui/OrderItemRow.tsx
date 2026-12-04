'use client'

import { type OrderCoverage, type OrderItem, ORDER_COVERAGES, coverageOf } from '@/domain'
import { attributionLabel } from '@/features/orders/core/order-detail-format'
import type { OrgMember } from '@/shared/org/membership'
import { formatBRLFromCents } from '@cbrl/br/money'
import {
  Button,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'

function CoverageTag({ covered, chargedApart }: { covered: boolean; chargedApart: boolean }) {
  if (covered) {
    return (
      <span className="bg-success-muted text-success-muted-foreground rounded px-1.5 py-0.5 text-xs">
        Consumo do plano
      </span>
    )
  }
  if (chargedApart) {
    return <span className="text-muted-foreground text-xs">· cobrado à parte do plano</span>
  }
  return null
}

export function OrderItemRow({
  item,
  members,
  memberByUserId,
  editable,
  pending,
  subscriptionCoverage,
  onRemove,
  onChangeAttribution,
  onChangeCoverage,
}: {
  item: OrderItem
  members: OrgMember[]
  memberByUserId: Record<string, OrgMember>
  editable: boolean
  pending: boolean
  subscriptionCoverage: { remaining: number | null } | null
  onRemove: () => void
  onChangeAttribution: (userId: string) => void
  onChangeCoverage: (coverage: OrderCoverage) => void
}) {
  const lineTotal = item.quantity * item.unitPriceCents
  const attributed = memberByUserId[item.attributedUserId]
  const covered = coverageOf(item) === 'subscription'
  const canCover =
    subscriptionCoverage !== null &&
    (subscriptionCoverage.remaining === null || subscriptionCoverage.remaining > 0 || covered)
  const showCoverage = editable && subscriptionCoverage !== null
  const chargedApart = subscriptionCoverage !== null && item.kind === 'service' && !covered
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="font-medium">{item.name}</span>
          <span className="text-muted-foreground text-xs uppercase">
            {item.kind === 'service' ? 'serviço' : 'produto'}
          </span>
          <CoverageTag covered={covered} chargedApart={chargedApart} />
        </div>
        <div className="text-muted-foreground mt-0.5 text-xs">
          {item.quantity} × {formatBRLFromCents(item.unitPriceCents)}
          {item.commission && !covered ? (
            <>
              {' · comissão '}
              {item.commission.kind === 'percentage'
                ? `${item.commission.value}%`
                : formatBRLFromCents(item.commission.value)}
            </>
          ) : null}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {showCoverage ? (
          <Select
            value={coverageOf(item)}
            onValueChange={(value) => {
              const coverage = ORDER_COVERAGES.find((c) => c === value)
              if (coverage) onChangeCoverage(coverage)
            }}
            disabled={pending}
          >
            <Label htmlFor={`coverage-${item.id}`} className="sr-only">
              Cobertura do item
            </Label>
            <SelectTrigger id={`coverage-${item.id}`} size="sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="sale">Venda</SelectItem>
              <SelectItem value="subscription" disabled={!canCover}>
                Consumo do plano
              </SelectItem>
            </SelectContent>
          </Select>
        ) : null}
        {editable ? (
          <Select
            value={item.attributedUserId}
            onValueChange={(value) => onChangeAttribution(value)}
            disabled={pending}
          >
            <Label htmlFor={`attribution-${item.id}`} className="sr-only">
              {attributionLabel(item.kind)}
            </Label>
            <SelectTrigger id={`attribution-${item.id}`} size="sm">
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
        ) : (
          <span className="text-muted-foreground text-xs">{attributed?.name ?? '—'}</span>
        )}
        <span className="w-24 text-right font-medium tabular-nums">
          {covered ? (
            <span className="text-muted-foreground text-xs">Plano</span>
          ) : (
            formatBRLFromCents(lineTotal)
          )}
        </span>
        {editable ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRemove}
            disabled={pending}
            aria-label="Remover item"
          >
            ✕
          </Button>
        ) : null}
      </div>
    </li>
  )
}
