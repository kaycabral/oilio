'use client'

import {
  DEFAULT_MEASURE_UNIT,
  MEASURE_UNIT_SYMBOL,
  ORDER_COVERAGES,
  computeItemLineTotal,
  formatQuantity,
  formatQuantityWithUnit,
  type ItemCommission,
  type OrderItem,
} from '@/domain'
import { attributionLabel, typedQuantity } from '@/features/orders/core/order-detail-format'
import type { DraftItem } from '@/features/orders/core/order-draft'
import type { OrgMember } from '@/shared/org/membership'
import {
  formatAmountFromCents,
  formatBRLFromCents,
  maskBRLInput,
  parseBRLInput,
} from '@cbrl/br/money'
import {
  Badge,
  Button,
  FieldError,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'
import { Package, Scissors, Trash2 } from 'lucide-react'
import { useState } from 'react'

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
    roleLabel: string
    attributed: OrgMember | undefined
    commission: ItemCommission | null
  },
): string[] {
  const starting = item.startingPriceCents ?? null
  if (starting !== null && item.priceConfirmed !== true) {
    const parts = [`a partir de ${formatBRLFromCents(starting)}`]
    if (!ctx.editable) parts.push(`${ctx.roleLabel}: ${ctx.attributed?.name ?? '—'}`)
    return parts
  }
  const parts = [
    `${formatQuantityWithUnit(item.quantity, item.measureUnit ?? DEFAULT_MEASURE_UNIT)} × ${formatBRLFromCents(item.unitPriceCents)}`,
  ]
  if (!ctx.editable) parts.push(`${ctx.roleLabel}: ${ctx.attributed?.name ?? '—'}`)
  if (ctx.commission && !ctx.covered) {
    const own = ctx.commission.source === 'member' ? ' do profissional' : ''
    parts.push(`comissão ${commissionText(ctx.commission.rule)}${own}`)
  }
  if (ctx.chargedApart) parts.push('cobrado à parte do plano')
  return parts
}

function FinalPriceField({
  item,
  startingPriceCents,
  onChange,
}: {
  item: DraftItem
  startingPriceCents: number
  onChange: (patch: Partial<DraftItem>) => void
}) {
  const [text, setText] = useState(
    item.priceConfirmed === true ? formatAmountFromCents(item.unitPriceCents) : '',
  )
  const cents = text.trim() === '' ? null : parseBRLInput(text)
  const tooLow = cents !== null && cents < startingPriceCents
  const id = `final-price-${item.key}`
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id} className="sr-only">
        Valor final de {item.name}
      </Label>
      <InputGroup className="w-40">
        <InputGroupAddon>R$</InputGroupAddon>
        <InputGroupInput
          id={id}
          autoComplete="off"
          inputMode="decimal"
          placeholder={formatAmountFromCents(startingPriceCents)}
          value={text}
          aria-invalid={tooLow}
          onChange={(e) => {
            const next = maskBRLInput(e.target.value)
            setText(next)
            const parsed = next.trim() === '' ? null : parseBRLInput(next)
            const valid = parsed !== null && parsed >= startingPriceCents
            onChange({
              unitPriceCents: valid ? parsed : startingPriceCents,
              priceConfirmed: valid,
            })
          }}
        />
      </InputGroup>
      {tooLow ? <FieldError>Mínimo {formatBRLFromCents(startingPriceCents)}</FieldError> : null}
    </div>
  )
}

function QuantityField({
  item,
  onChange,
}: {
  item: DraftItem
  onChange: (patch: Partial<DraftItem>) => void
}) {
  const unit = item.measureUnit ?? DEFAULT_MEASURE_UNIT
  const [text, setText] = useState(formatQuantity(item.quantity))
  const id = `quantity-${item.key}`
  const commit = () => {
    const quantity = typedQuantity(text, unit)
    if (quantity === null || quantity === 0) {
      setText(formatQuantity(item.quantity))
      return
    }
    setText(formatQuantity(quantity))
    if (quantity !== item.quantity) onChange({ quantity })
  }
  return (
    <div className="flex items-center gap-1.5">
      <Label htmlFor={id} className="sr-only">
        Quantidade de {item.name}
      </Label>
      <InputGroup className="w-28">
        <InputGroupInput
          id={id}
          autoComplete="off"
          inputMode="decimal"
          value={text}
          className="tabular-nums"
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return
            e.preventDefault()
            commit()
          }}
        />
        <InputGroupAddon align="inline-end">{MEASURE_UNIT_SYMBOL[unit]}</InputGroupAddon>
      </InputGroup>
    </div>
  )
}

function LineAmount({
  covered,
  pending,
  totalCents,
}: {
  covered: boolean
  pending: boolean
  totalCents: number
}) {
  if (covered) return <span className="text-muted-foreground font-normal">Plano</span>
  if (pending) return <span className="text-muted-foreground font-normal">—</span>
  return formatBRLFromCents(totalCents)
}

function CoverageSelect({
  item,
  canCover,
  onChange,
}: {
  item: DraftItem
  canCover: boolean
  onChange: (patch: Partial<DraftItem>) => void
}) {
  return (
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
  )
}

function ItemControls({
  item,
  members,
  attributed,
  roleLabel,
  showFinalPrice,
  showCoverage,
  canCover,
  onChange,
}: {
  item: DraftItem
  members: OrgMember[]
  attributed: OrgMember | undefined
  roleLabel: string
  showFinalPrice: boolean
  showCoverage: boolean
  canCover: boolean
  onChange: (patch: Partial<DraftItem>) => void
}) {
  return (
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
      {item.kind === 'product' ? <QuantityField item={item} onChange={onChange} /> : null}
      {showFinalPrice ? (
        <FinalPriceField
          item={item}
          startingPriceCents={item.startingPriceCents ?? 0}
          onChange={onChange}
        />
      ) : null}
      {showCoverage ? <CoverageSelect item={item} canCover={canCover} onChange={onChange} /> : null}
    </div>
  )
}

export function OrderItemRow({
  item,
  members,
  memberByUserId,
  editable,
  subscriptionCoverage,
  commission,
  onRemove,
  onChange,
}: {
  item: DraftItem
  commission: ItemCommission | null
  members: OrgMember[]
  memberByUserId: Record<string, OrgMember>
  editable: boolean
  subscriptionCoverage: { remaining: number | null } | null
  onRemove: () => void
  onChange: (patch: Partial<DraftItem>) => void
}) {
  const lineTotal = computeItemLineTotal(item)
  const attributed = memberByUserId[item.attributedUserId]
  const covered = item.coverage === 'subscription'
  const canCover =
    subscriptionCoverage !== null &&
    (subscriptionCoverage.remaining === null || subscriptionCoverage.remaining > 0 || covered)
  const showCoverage = editable && subscriptionCoverage !== null
  const chargedApart = subscriptionCoverage !== null && item.kind === 'service' && !covered
  const isService = item.kind === 'service'
  const KindIcon = isService ? Scissors : Package
  const roleLabel = attributionLabel(item.kind)
  const startingPriceCents = item.startingPriceCents ?? null
  const pricePending = startingPriceCents !== null && item.priceConfirmed !== true && !covered

  const meta = itemMeta(item, {
    editable,
    covered,
    chargedApart,
    roleLabel,
    attributed,
    commission,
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
            {pricePending ? <Badge variant="warning">Definir valor</Badge> : null}
          </div>
          <p className="text-muted-foreground mt-0.5 text-xs">{meta.join(' · ')}</p>
        </div>
        <span className="text-ui shrink-0 font-semibold tabular-nums">
          <LineAmount covered={covered} pending={pricePending} totalCents={lineTotal} />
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
        <ItemControls
          item={item}
          members={members}
          attributed={attributed}
          roleLabel={roleLabel}
          showFinalPrice={startingPriceCents !== null && !covered}
          showCoverage={showCoverage}
          canCover={canCover}
          onChange={onChange}
        />
      ) : null}
    </li>
  )
}
