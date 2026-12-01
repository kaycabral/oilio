'use client'

import type { FixedCostCategory } from '@/domain'
import { FIXED_COST_DEFAULT_CATEGORY, isFixedCostCategory } from '@/domain'
import { createFixedCost } from '@/features/finance/adapters/fixed-costs.actions'
import { useDialogFields } from '@/hooks/use-dialog-fields'
import {
  CreateDialog,
  Input,
  Label,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@cbrl/design'
import { Plus } from 'lucide-react'
import { useId, useState, useTransition } from 'react'

export const FIXED_COST_CATEGORY_LABELS: Record<FixedCostCategory, string> = {
  expense_admin: 'Administrativa',
  expense_commercial: 'Comercial',
  expense_financial: 'Financeira',
}

const TITLE = 'Financeiro'
const DESCRIPTION = 'Custos fixos e ponto de equilíbrio da unidade.'

export function FinanceHeader({ unitId }: { unitId: string | null }) {
  const [open, setOpen] = useState(false)
  if (!unitId) return <PageHeader title={TITLE} description={DESCRIPTION} />
  return (
    <>
      <PageHeader
        title={TITLE}
        description={DESCRIPTION}
        primaryAction={{ label: 'Novo custo fixo', icon: Plus, onSelect: () => setOpen(true) }}
      />
      <FixedCostDialog unitId={unitId} open={open} onOpenChange={setOpen} />
    </>
  )
}

function FixedCostDialog({
  unitId,
  open,
  onOpenChange,
}: {
  unitId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const fields = useDialogFields()
  const nameId = useId()
  const amountId = useId()
  const categoryId = useId()
  const [category, setCategory] = useState<FixedCostCategory>(FIXED_COST_DEFAULT_CATEGORY)

  function onSubmit() {
    const formData = fields.readFormData()
    setError(null)
    startTransition(async () => {
      const res = await createFixedCost(formData)
      if (res.ok) {
        setCategory(FIXED_COST_DEFAULT_CATEGORY)
        onOpenChange(false)
      } else {
        setError(res.error)
      }
    })
  }

  return (
    <CreateDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Novo custo fixo"
      description="Aluguel, salários, luz… vale por mês."
      onSubmit={onSubmit}
      canSubmit={fields.isValid}
      pending={pending}
      submitLabel="Adicionar custo fixo"
    >
      <fieldset
        ref={fields.ref}
        onInput={fields.refresh}
        onChange={fields.refresh}
        className="contents"
      >
        <input type="hidden" name="unitId" value={unitId} />
        <input type="hidden" name="category" value={category} />

        <div className="flex flex-col gap-1">
          <Label htmlFor={nameId} className="text-sm font-medium">
            Nome
          </Label>
          <Input
            id={nameId}
            name="name"
            placeholder="Aluguel"
            minLength={2}
            maxLength={60}
            required
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor={amountId} className="text-sm font-medium">
            Valor mensal (R$)
          </Label>
          <Input
            id={amountId}
            name="amount"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0.01"
            placeholder="0,00"
            required
          />
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor={categoryId} className="text-sm font-medium">
            Categoria
          </Label>
          <Select
            value={category}
            onValueChange={(v) => {
              if (isFixedCostCategory(v)) setCategory(v)
            }}
          >
            <SelectTrigger id={categoryId}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(FIXED_COST_CATEGORY_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {error ? <p className="text-destructive text-sm">{error}</p> : null}
      </fieldset>
    </CreateDialog>
  )
}
