'use client'

import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@cbrl/design'
import { ChevronsUpDown } from 'lucide-react'

export type MultiSelectOption = { value: string; label: string }

export function multiSelectSummary({
  options,
  selected,
  all,
  allLabel,
  placeholder,
  countLabel,
}: {
  options: readonly MultiSelectOption[]
  selected: ReadonlySet<string>
  all: boolean
  allLabel: string
  placeholder: string
  countLabel: (count: number) => string
}): string {
  if (all) return allLabel
  const picked = options.filter((o) => selected.has(o.value))
  if (picked.length === 0) return placeholder
  if (picked.length <= 2) return picked.map((o) => o.label).join(', ')
  return countLabel(picked.length)
}

const keepOpen = (event: Event) => event.preventDefault()

export function MultiSelect({
  id,
  options,
  selected,
  onSelectedChange,
  all,
  onAllChange,
  allLabel,
  placeholder,
  countLabel,
  invalid,
}: {
  id?: string
  options: readonly MultiSelectOption[]
  selected: ReadonlySet<string>
  onSelectedChange: (next: Set<string>) => void
  all: boolean
  onAllChange: ((all: boolean) => void) | null
  allLabel: string
  placeholder: string
  countLabel: (count: number) => string
  invalid?: boolean
}) {
  const everyValue = options.map((o) => o.value)
  const allChecked = onAllChange
    ? all
    : everyValue.length > 0 && everyValue.every((v) => selected.has(v))

  function setAll(on: boolean): void {
    if (onAllChange) {
      onAllChange(on)
      if (!on) onSelectedChange(new Set())
      return
    }
    onSelectedChange(new Set(on ? everyValue : []))
  }

  function setOne(value: string, on: boolean): void {
    const next = all ? new Set(everyValue) : new Set(selected)
    if (on) next.add(value)
    else next.delete(value)
    if (all && onAllChange) onAllChange(false)
    onSelectedChange(next)
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          aria-invalid={invalid || undefined}
          className="w-full justify-between font-normal"
        >
          <span className="truncate">
            {multiSelectSummary({ options, selected, all, allLabel, placeholder, countLabel })}
          </span>
          <ChevronsUpDown className="text-muted-foreground" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-(--radix-dropdown-menu-trigger-width)">
        <DropdownMenuCheckboxItem
          indicator="checkbox"
          checked={allChecked}
          onSelect={keepOpen}
          onCheckedChange={(on) => setAll(on === true)}
        >
          {allLabel}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        {options.map((o) => (
          <DropdownMenuCheckboxItem
            key={o.value}
            indicator="checkbox"
            checked={all || selected.has(o.value)}
            onSelect={keepOpen}
            onCheckedChange={(on) => setOne(o.value, on === true)}
          >
            {o.label}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
