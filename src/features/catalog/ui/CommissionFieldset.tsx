'use client'

import type { CommissionRule } from '@/domain'
import {
  COMMISSION_KIND_LABELS,
  commissionKindFor,
  formatCents,
  formatCommissionInput,
  type CommissionKind,
} from '@/features/catalog/core/catalog-item-format'
import { Input, Label } from '@cbrl/design'
import { useId, useState } from 'react'

export function CommissionFieldset({
  commission,
  minTotal,
}: {
  commission: CommissionRule | null
  minTotal?: { cents: number | null }
}) {
  const uid = useId()
  const [commissionKind, setCommissionKind] = useState<CommissionKind>(
    commissionKindFor(commission),
  )
  return (
    <fieldset className="border-border rounded-md border p-3">
      <legend className="text-ui px-1 font-medium">Comissão (padrão)</legend>
      <div className="flex gap-3 py-2">
        {(['none', 'percentage', 'fixed'] as const).map((k) => (
          <label key={k} className="text-ui flex items-center gap-2">
            <input
              type="radio"
              name="commissionKind"
              value={k}
              checked={commissionKind === k}
              onChange={() => setCommissionKind(k)}
            />
            {COMMISSION_KIND_LABELS[k]}
          </label>
        ))}
      </div>
      {commissionKind !== 'none' ? (
        <div className="flex flex-col gap-2 pt-1">
          <Label htmlFor={`${uid}-catalog-commissionValue`} className="text-ui font-medium">
            {commissionKind === 'percentage' ? 'Percentual (%)' : 'Valor (R$)'}
          </Label>
          <Input
            autoComplete="off"
            id={`${uid}-catalog-commissionValue`}
            name="commissionValue"
            type="text"
            inputMode="decimal"
            defaultValue={formatCommissionInput(commission)}
            required
          />
        </div>
      ) : null}
      {commissionKind !== 'none' && minTotal ? (
        <CommissionMinTotalField cents={minTotal.cents} />
      ) : null}
    </fieldset>
  )
}

function CommissionMinTotalField({ cents }: { cents: number | null }) {
  const uid = useId()
  return (
    <div className="flex flex-col gap-2 pt-3">
      <Label htmlFor={`${uid}-catalog-commissionMinTotal`} className="text-ui font-medium">
        Comissão só a partir de (R$){' '}
        <span className="text-muted-foreground font-normal">opcional</span>
      </Label>
      <Input
        autoComplete="off"
        id={`${uid}-catalog-commissionMinTotal`}
        name="commissionMinTotal"
        type="text"
        inputMode="decimal"
        placeholder="0,00"
        defaultValue={cents === null ? '' : formatCents(cents)}
        aria-describedby={`${uid}-catalog-commissionMinTotal-hint`}
      />
      <span id={`${uid}-catalog-commissionMinTotal-hint`} className="text-muted-foreground text-xs">
        Vale para o total do item na venda (preço × quantidade). Abaixo desse valor o profissional
        não recebe comissão por ele. Deixe em branco para comissionar sempre. Mudar aqui não altera
        vendas já feitas.
      </span>
    </div>
  )
}
