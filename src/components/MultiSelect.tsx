'use client'

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@cbrl/design'
import { ChevronsUpDown } from 'lucide-react'
import { useState } from 'react'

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
  const [open, setOpen] = useState(false)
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
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <InputGroup className="cursor-pointer">
          <InputGroupInput
            autoComplete="off"
            id={id}
            readOnly
            role="combobox"
            aria-expanded={open}
            aria-haspopup="menu"
            aria-invalid={invalid || undefined}
            className="cursor-pointer"
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
                e.preventDefault()
                setOpen(true)
              }
            }}
            value={multiSelectSummary({
              options,
              selected,
              all,
              allLabel,
              placeholder,
              countLabel,
            })}
          />
          <InputGroupAddon align="inline-end">
            <ChevronsUpDown aria-hidden="true" />
          </InputGroupAddon>
        </InputGroup>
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
